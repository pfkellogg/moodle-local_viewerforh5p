// This file is part of Moodle - https://moodle.org/
//
// Moodle is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License
// as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version.
//
// Moodle is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty
// of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License along with Moodle. If not, see
// <https://www.gnu.org/licenses/>.

/**
 * Viewer for H5P (Moodle): lists every question and answer in the H5P on the page, the right ones marked, for the
 * people allowed to see it (capability local/viewerforh5p:view). It reads only what H5P already sends to the browser.
 *
 * @module     local_viewerforh5p/viewer
 * @copyright  2026 Patrick Kellogg
 * @license    https://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
import {getStrings} from 'core/str';

// The panel's words, from the language file (lang/en/local_viewerforh5p.php)
const KEYS = ['pluginname', 'close', 'nocontent', 'type', 'title', 'untitled', 'id', 'secured', 'exposed',
  'securednothing', 'noquestions', 'time', 'end', 'questionlabel', 'correct', 'incorrect', 'notext', 'top',
  'xapicoverage', 'verbs', 'interactiontype', 'scoring', 'completion', 'activitytype', 'yes', 'no',
  'true', 'false', 'item', 'seemarked', 'choosecorrect', 'option', 'sampleanswer', 'sentence', 'image', 'imagen',
  'hotspot', 'findhotspot', 'word', 'card', 'matchpairs', 'matchingpair', 'question', 'slide', 'element',
  'interactionat', 'endsummary', 'node', 'panel', 'page', 'stage',
  'countinteraction', 'blank', 'pair', 'across', 'down', 'countquestion', 'countslide', 'countitem', 'countnode', 'countstep'];
let S = {};
const tr = (k, a) => {
  const s = S[k] === undefined ? k : S[k];
  return a === undefined ? s : s.split('{$a}').join(String(a));
};

/**
 * Show the viewer on this page, once the page's H5P are found.
 */
export const init = async() => {
  const list = await getStrings(KEYS.map((key) => ({key, component: 'local_viewerforh5p'})));
  S = {};
  KEYS.forEach((k, i) => {
 S[k] = list[i];
});

  // ─── Utilities ────────────────────────────────────────────────────────────

  /**
   *
   * @param {*} str
   */
  function safeJson(str) {
    if (!str) {
 return null;
}
    if (typeof str === 'object') {
 return str;
}
    try {
      return JSON.parse(str);
    } catch (e) {
      return null;
    }
  }

  /**
   *
   * @param {*} library
   */
  function machineName(library) {
    // Library may be "H5P.MultiChoice 1.16" or just "H5P.MultiChoice"
    return (library || '').split(' ')[0];
  }

  /**
   *
   * @param {*} html
   */
  function stripHtml(html) {
    // DOMParser makes an inert document: no scripts run and no images load (a div's innerHTML would load them).
    var doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
    return doc.body ? doc.body.textContent || '' : '';
  }

  // ─── Image helpers ────────────────────────────────────────────────────────

  // Current content ID — set per-content during extraction.
  var _currentContentUrl = '';

  /**
   *
   * @param {*} path
   */
  function resolveH5PPath(path) {
    if (!path) {
 return null;
}
    if (path.indexOf('http') === 0) {
 return path;
}
    var clean = path.replace(/\\\//g, '/');
    // Moodle gives each item's folder (contentUrl, e.g. /pluginfile.php/1/core_h5p/content/1).
    if (_currentContentUrl) {
 return _currentContentUrl.replace(/\/$/, '') + '/' + clean;
}
    return '';
  }

  /**
   *
   * @param {*} el
   */
  function getElementImage(el) {
    if (!el || !el.type || !el.type.params) {
 return null;
}
    var lib = (el.type.library || '').split(' ')[0];
    if (lib === 'H5P.Image' && el.type.params.file && el.type.params.file.path) {
      return resolveH5PPath(el.type.params.file.path);
    }
    return null;
  }

  /**
   *
   * @param {*} params
   */
  function getMediaImage(params) {
    if (!params || !params.media || !params.media.type || !params.media.type.params) {
 return null;
}
    var lib = (params.media.type.library || '').split(' ')[0];
    if (lib === 'H5P.Image' && params.media.type.params.file && params.media.type.params.file.path) {
      return resolveH5PPath(params.media.type.params.file.path);
    }
    return null;
  }

  // ─── Per-type question extractors ─────────────────────────────────────────
  // Each extractor receives (params, location) and returns an array of:
  //   { location, question, answers: [{text, correct, image}], type, media }

  var extractors = {};

  // H5P.MultiChoice
  extractors['H5P.MultiChoice'] = function(params, loc) {
    var q = stripHtml(params.question || '');
    var media = getMediaImage(params);
    var answers = (params.answers || []).map(function(a) {
      return {text: stripHtml(a.text || ''), correct: !!a.correct};
    });
    return [{location: loc, question: q, answers: answers, type: 'Multiple Choice', media: media}];
  };

  // H5P.TrueFalse
  extractors['H5P.TrueFalse'] = function(params, loc) {
    var q = stripHtml(params.question || '');
    return [
      {
        location: loc,
        question: q,
        type: 'True / False',
        answers: [
          {text: tr('true'), correct: params.correct === 'true'},
          {text: tr('false'), correct: params.correct === 'false'}
        ]
      }
    ];
  };

  // H5P.Blanks (Fill in the Blanks)
  extractors['H5P.Blanks'] = function(params, loc) {
    return (params.questions || []).map(function(rawQ, idx) {
      var text = stripHtml(rawQ || '');
      // Correct answers are the *value* inside *...*
      var answers = [];
      var re = /\*([^*]+)\*/g,
        m;
      while ((m = re.exec(rawQ)) !== null) {
        // Multiple accepted: slash-separated
        starAnswers(m[1]).forEach(function(a) {
          answers.push({text: a, correct: true});
        });
      }
      return {
        location: loc + ' › Gap ' + (idx + 1),
        question: text.replace(/\*[^*]+\*/g, '_____'),
        answers: answers,
        type: 'Fill in the Blanks'
      };
    });
  };

  // H5P.SingleChoiceSet
  extractors['H5P.SingleChoiceSet'] = function(params, loc) {
    return (params.choices || []).map(function(choice, idx) {
      var q = stripHtml(choice.question || '');
      var answers = (choice.answers || []).map(function(a, ai) {
        return {text: stripHtml(a || ''), correct: ai === 0}; // First is always correct
      });
      return {location: loc + ' › Question ' + (idx + 1), question: q, answers: answers, type: 'Single Choice Set'};
    });
  };

  // H5P.DragQuestion
  extractors['H5P.DragQuestion'] = function(params, loc) {
    var taskDesc = stripHtml(params.taskDescription || '');
    var task = (params.question && params.question.task) || {};
    var elements = task.elements || [];
    var items = []

    ;(task.dropZones || []).forEach(function(dz, di) {
      var dzLabel = stripHtml(dz.label || 'Drop Zone ' + (di + 1));
      var answers = (dz.correctElements || []).map(function(elId) {
        var el = elements[parseInt(elId, 10)];
        var text = el && el.type && el.type.params ? stripHtml(el.type.params.text || el.type.params.alt || String(elId)) :
            String(elId);
        var image = getElementImage(el);
        return {text: text, correct: true, image: image};
      });

      // Also list the draggables that do NOT belong here as wrong options
      elements.forEach(function(el, ei) {
        var alreadyCorrect = (dz.correctElements || []).indexOf(String(ei)) !== -1;
        if (!alreadyCorrect) {
          var text = el.type && el.type.params ? stripHtml(el.type.params.text || el.type.params.alt || tr('item', ei + 1)) :
              tr('item', ei + 1);
          var image = getElementImage(el);
          answers.push({text: text, correct: false, image: image});
        }
      });

      items.push({
        location: loc + ' › Drop Zone ' + (di + 1),
        question: taskDesc ? taskDesc + ' — ' + dzLabel : dzLabel,
        answers: answers,
        type: 'Drag and Drop'
      });
    });
    return items;
  };

  // H5P.MarkTheWords
  extractors['H5P.MarkTheWords'] = function(params, loc) {
    var text = stripHtml(params.taskDescription || '');
    var body = params.textField || '';
    var words = [];
    var re = /\*([^*]+)\*/g,
      m;
    while ((m = re.exec(body)) !== null) {
      words.push({text: m[1], correct: true});
    }
    return [
      {
        location: loc,
        question: text,
        answers: words.length ? words : [{text: tr('seemarked'), correct: true}],
        type: 'Mark the Words'
      }
    ];
  };

  // H5P.Summary
  extractors['H5P.Summary'] = function(params, loc) {
    var intro = stripHtml(params.intro || tr('choosecorrect'));
    return (params.summaries || []).map(function(s, idx) {
      var answers = (s.summary || []).map(function(stmt, si) {
        return {text: stripHtml(stmt || ''), correct: si === 0}; // Index 0 is always the correct statement
      });
      return {
        location: loc + ' › Part ' + (idx + 1),
        question: intro,
        answers: answers,
        type: 'Summary'
      };
    });
  };

  // H5P.Flashcards
  extractors['H5P.Flashcards'] = function(params, loc) {
    return (params.cards || []).map(function(card, idx) {
      return {
        location: loc + ' › Card ' + (idx + 1),
        question: stripHtml(card.text || ''),
        answers: [{text: stripHtml(card.answer || ''), correct: true}],
        type: 'Flashcards'
      };
    });
  };

  // ─── More question types (field names from each type's semantics.json) ────

  // "*answer/other:tip*" or "*answer\+right feedback\-wrong feedback:tip*" -> ["answer", "other"]
  /**
   *
   * @param {*} inner
   */
  function starAnswers(inner) {
    var s = String(inner || '');
    var colon = s.search(/(^|[^\\]):/);
    if (colon !== -1) {
 s = s.slice(0, colon + (s[colon] === ':' ? 0 : 1));
}
    s = s.replace(/\\[+-][\s\S]*$/, '');
    return s.split('/').map(function(a) {
 return stripHtml(a.replace(/\\:/g, ':')).trim();
}).filter(Boolean);
  }
  /**
   *
   * @param {*} html
   */
  function starTexts(html) {
    var out = [],
re = /\*([^*]+)\*/g,
m;
    while ((m = re.exec(String(html || ''))) !== null) {
 out.push(m[1]);
}
    return out;
  }
  /**
   *
   * @param {*} list
   * @param {*} toText
   */
  function inOrder(list, toText) {
    return list.map(function(x, i) {
 return {text: (i + 1) + '. ' + toText(x), correct: true};
});
  }
  /**
   *
   * @param {*} lib
   */
  function mediaAlt(lib) {
    var p = (lib && lib.params) || {};
    return stripHtml(p.alt || p.title || (lib && lib.metadata && lib.metadata.title) || '');
  }

  // H5P.DragText (Drag the Words)
  extractors['H5P.DragText'] = function(params, loc) {
    var answers = [];
    starTexts(params.textField).forEach(function(inner) {
      starAnswers(inner).forEach(function(a) {
 answers.push({text: a, correct: true});
});
    });
    String(params.distractors || '').replace(/\*([^*]+)\*/g, function(_, d) {
      answers.push({text: stripHtml(d), correct: false}); return '';
    });
    var body = stripHtml(String(params.textField || '').replace(/\*[^*]+\*/g, '_____'));
    var task = stripHtml(params.taskDescription || '');
    return [{location: loc, question: task ? task + ' — ' + body : body, answers: answers, type: 'Drag the Words'}];
  };

  // H5P.AdvancedBlanks
  extractors['H5P.AdvancedBlanks'] = function(params, loc) {
    var c = params.content || {};
    var text = stripHtml(c.blanksText || '');
    return (c.blanksList || []).map(function(b, i) {
      var answers = String(b.correctAnswerText || '').split('/').map(function(a) {
        return {text: stripHtml(a).trim(), correct: true};
      }).filter(function(a) {
 return a.text;
})
      ;(b.incorrectAnswersList || []).forEach(function(w) {
        if (w && w.incorrectAnswerText) {
 answers.push({text: stripHtml(w.incorrectAnswerText), correct: false});
}
      });
      return {location: loc + ' › ' + tr('blank', i + 1), question: stripHtml(c.task || '') || text, answers: answers,
          type: 'Advanced Fill in the Blanks'};
    });
  };

  // H5P.MultiMediaChoice (Image Choice)
  extractors['H5P.MultiMediaChoice'] = function(params, loc) {
    var answers = (params.options || []).map(function(o, i) {
      return {text: mediaAlt(o.media) || tr('option', i + 1), correct: !!o.correct};
    });
    return [{location: loc, question: stripHtml(params.question || ''), answers: answers, type: 'Image Choice'}];
  };

  // H5P.Essay: the keywords it looks for, and the sample answer
  extractors['H5P.Essay'] = function(params, loc) {
    var answers = (params.keywords || []).map(function(k) {
      var alts = (k.alternatives || []).filter(Boolean);
      var pts = k.options && k.options.points ? ' (' + k.options.points + ' pt)' : '';
      return {text: stripHtml(k.keyword || '') + (alts.length ? ' / ' + alts.map(stripHtml).join(' / ') : '') + pts, correct: true};
    });
    var sample = stripHtml((params.solution && params.solution.sample) || '');
    if (sample) {
 answers.push({text: tr('sampleanswer', sample), correct: true});
}
    return [{location: loc, question: stripHtml(params.taskDescription || ''), answers: answers, type: 'Essay (keywords)'}];
  };

  // H5P.Dictation
  extractors['H5P.Dictation'] = function(params, loc) {
    return (params.sentences || []).map(function(s, i) {
      return {location: loc + ' › ' + tr('sentence', i + 1), question: stripHtml(s.description || params.taskDescription || ''),
          answers: [{text: stripHtml(s.text || ''), correct: true}], type: 'Dictation'};
    });
  };

  // H5P.SortParagraphs: the paragraphs are stored in the right order
  extractors['H5P.SortParagraphs'] = function(params, loc) {
    return [{location: loc, question: stripHtml(params.taskDescription || ''), answers: inOrder(params.paragraphs || [],
        stripHtml), type: 'Sort the Paragraphs (right order)'}];
  };

  // H5P.ImageSequencing: the images are stored in the right order
  extractors['H5P.ImageSequencing'] = function(params, loc) {
    return [{location: loc, question: stripHtml(params.taskDescription || ''), answers: inOrder(params.sequenceImages || [],
        function(s) {
 return stripHtml(s.imageDescription || '') || tr('image');
}), type: 'Image Sequencing (right order)'}];
  };

  // H5P.ImageHotspotQuestion (Find the Hotspot) and H5P.ImageMultipleHotspotQuestion (Find Multiple Hotspots)
  /**
   *
   * @param {*} settings
   * @param {*} loc
   * @param {*} type
   */
  function hotspotItems(settings, loc, type) {
    var hs = (settings && settings.hotspot) || [];
    var answers = hs.map(function(h, i) {
      var c = h.computedSettings || {};
      var where = c.x !== undefined ? ' ' + tr('across', Math.round(c.x)) + ', ' + tr('down', Math.round(c.y)) + (c.figure ?
          ' (' + c.figure + ')' : '') : '';
      return {text: tr('hotspot', i + 1) + where, correct: !!(h.userSettings && h.userSettings.correct)};
    });
    var q = stripHtml((settings && settings.taskDescription) || tr('findhotspot'));
    if (settings && settings.numberHotspots) {
 q += ' (find ' + settings.numberHotspots + ')';
}
    return [{location: loc, question: q, answers: answers, type: type}];
  }
  extractors['H5P.ImageHotspotQuestion'] = function(params, loc) {
    var s = (params.imageHotspotQuestion && params.imageHotspotQuestion.hotspotSettings) || {};
    return hotspotItems(s, loc, 'Find the Hotspot');
  };
  extractors['H5P.ImageMultipleHotspotQuestion'] = function(params, loc) {
    var s = (params.imageMultipleHotspotQuestion && params.imageMultipleHotspotQuestion.hotspotSettings) || {};
    return hotspotItems(s, loc, 'Find Multiple Hotspots');
  };

  // H5P.Crossword
  extractors['H5P.Crossword'] = function(params, loc) {
    return (params.words || []).map(function(w, i) {
      return {location: loc + ' › ' + tr('word', i + 1) + (w.orientation ? ' (' + w.orientation + ')' : ''),
          question: stripHtml(w.clue || ''), answers: [{text: stripHtml(w.answer || ''), correct: true}], type: 'Crossword'};
    });
  };

  // H5P.FindTheWords
  extractors['H5P.FindTheWords'] = function(params, loc) {
    var words = String(params.wordList || '').split(',').map(function(w) {
 return stripHtml(w).trim();
}).filter(Boolean);
    return [{location: loc, question: stripHtml(params.taskDescription || ''), answers: words.map(function(w) {
 return {text: w, correct: true};
}), type: 'Find the Words'}];
  };

  // H5P.GuessTheAnswer
  extractors['H5P.GuessTheAnswer'] = function(params, loc) {
    return [{location: loc, question: stripHtml(params.taskDescription || ''), answers: [{text: stripHtml(params.solutionText ||
        ''), correct: true}], type: 'Guess the Answer'}];
  };

  // H5P.SpeakTheWords
  extractors['H5P.SpeakTheWords'] = function(params, loc) {
    return [{location: loc, question: stripHtml(params.question || ''), answers: (params.acceptedAnswers || []).map(function(a) {
 return {text: stripHtml(a), correct: true};
}), type: 'Speak the Words'}];
  };

  // H5P.Dialogcards: front and back of each card
  extractors['H5P.Dialogcards'] = function(params, loc) {
    return (params.dialogs || []).map(function(d, i) {
      return {location: loc + ' › ' + tr('card', i + 1), question: stripHtml(d.text || ''), answers: [{text: stripHtml(d.answer ||
          ''), correct: true}], type: 'Dialog Cards'};
    });
  };

  // H5P.ImagePair and H5P.MemoryGame: which pictures go together
  /**
   *
   * @param {*} cards
   * @param {*} loc
   * @param {*} type
   * @param {*} intro
   */
  function pairItems(cards, loc, type, intro) {
    return (cards || []).map(function(c, i) {
      var a = stripHtml(c.imageAlt || '') || tr('imagen', i + 1);
      var b = stripHtml(c.matchAlt || '') || (c.match ? 'its matching image' : 'the same image');
      return {location: loc + ' › ' + tr('pair', i + 1), question: intro, answers: [{text: a + ' ↔ ' + b + (c.description ?
          ' — ' + stripHtml(c.description) : ''), correct: true}], type: type};
    });
  }
  extractors['H5P.ImagePair'] = function(params, loc) {
    return pairItems(params.cards, loc, 'Image Pairing', stripHtml(params.taskDescription || tr('matchpairs')));
  };
  extractors['H5P.MemoryGame'] = function(params, loc) {
    return pairItems(params.cards, loc, 'Memory Game', tr('matchingpair'));
  };

  // ─── Container / composite type parsers ───────────────────────────────────

  /**
   * Recursively extract all questions from any H5P params object.
   * `library`  – machine name string e.g. "H5P.MultiChoice"
   * `params`   – parsed JSON params for that library
   * `location` – human-readable path, e.g. "Slide 2 › Element 3"
   */
  // Content types that are purely presentational — never shown in the inspector
  var SKIP_TYPES = {
    'H5P.Text': true,
    'H5P.AdvancedText': true,
    'H5P.Image': true,
    'H5P.Video': true,
    'H5P.Audio': true,
    'H5P.Table': true,
    'H5P.Link': true,
    'H5P.DocumentationTool': true
  };

  /**
   *
   * @param {*} library
   * @param {*} params
   * @param {*} location
   */
  function extractAll(library, params, location) {
    var mn = machineName(library);
    var results = [];

    // Skip purely presentational types
    if (SKIP_TYPES[mn]) {
 return results;
}

    // Direct extractor match
    if (extractors[mn]) {
      return extractors[mn](params, location);
    }

    // ── H5P.QuestionSet ───────────────────────────────────────────────────
    if (mn === 'H5P.QuestionSet') {
      (params.questions || []).forEach(function(q, idx) {
        var childLib = q.library || '';
        var childParams = safeJson(q.params) || q.params || {};
        var loc = location + ' › ' + tr('question', idx + 1);
        results = results.concat(extractAll(childLib, childParams, loc));
      });
      return results;
    }

    // ── H5P.CoursePresentation ────────────────────────────────────────────
    if (mn === 'H5P.CoursePresentation') {
      var slides = (params.presentation && params.presentation.slides) || params.slides || [];
      slides.forEach(function(slide, si) {
        var slideLoc = location + ' › ' + tr('slide', si + 1)
        ;(slide.elements || []).forEach(function(el, ei) {
          if (!el.action) {
 return;
}
          var elLib = el.action.library || '';
          var elParams = safeJson(el.action.params) || el.action.params || {};
          var elLoc = slideLoc + ' › ' + tr('element', ei + 1);
          results = results.concat(extractAll(elLib, elParams, elLoc));
        });
      });
      return results;
    }

    // ── H5P.InteractiveVideo ──────────────────────────────────────────────
    if (mn === 'H5P.InteractiveVideo') {
      var ivAssets = (params.interactiveVideo && params.interactiveVideo.assets) || {};
      var interactions = (ivAssets.interactions || []).concat(params.interactionsWithoutPauses ||
          []).concat(params.interactions || []);
      interactions.forEach(function(ia, ii) {
        if (!ia.action) {
 return;
}
        var iaLib = ia.action.library || '';
        var iaParams = safeJson(ia.action.params) || ia.action.params || {};
        var time = ia.duration ? ia.duration.from : ii;
        var iaLoc = location + ' › ' + tr('interactionat', formatTime(time));
        var subCid = ia.action.subContentId || null;
        var extracted = extractAll(iaLib, iaParams, iaLoc);
        if (extracted.length) {
          extracted.forEach(function(e) {
            e.timestamp = time;
            e.subContentId = subCid;
          });
          results = results.concat(extracted);
        } else if (!SKIP_TYPES[machineName(iaLib)]) {
          // Unknown/non-question type — include as a step so it shows as a dot
          var label = iaParams.contentName || iaParams.title || iaParams.alt || '';
          results.push({
            location: iaLoc,
            question: label ? stripHtml(label) : machineName(iaLib),
            answers: [],
            type: machineName(iaLib),
            isQuestion: false,
            timestamp: time,
            subContentId: subCid
          });
        }
      });
      results.sort(function(a, b) {
        return (a.timestamp || 0) - (b.timestamp || 0);
      });

      // ── IV end-of-video summary task ─────────────────────────────────────
      // Stored at interactiveVideo.summary.task, NOT inside assets
      var ivSummaryBlock = params.interactiveVideo && params.interactiveVideo.summary;
      var ivSummary = ivSummaryBlock && ivSummaryBlock.task;
      if (ivSummary && ivSummary.library) {
        var sLib = ivSummary.library || '';
        var sParams = safeJson(ivSummary.params) || ivSummary.params || {};
        var sCid = ivSummary.subContentId || null;
        var sExtracted = extractAll(sLib, sParams, location + ' › ' + tr('endsummary'));
        sExtracted.forEach(function(e) {
          e.timestamp = Infinity;
          e.subContentId = sCid;
        });
        results = results.concat(sExtracted);
      }

      return results;
    }

    // ── H5P.Column ────────────────────────────────────────────────────────
    if (mn === 'H5P.Column') {
      (params.content || []).forEach(function(item, idx) {
        if (!item.content) {
 return;
}
        var cLib = item.content.library || '';
        var cParams = safeJson(item.content.params) || item.content.params || {};
        var cLoc = location + ' › ' + tr('item', idx + 1);
        results = results.concat(extractAll(cLib, cParams, cLoc));
      });
      return results;
    }

    // ── H5P.BranchingScenario ─────────────────────────────────────────────
    if (mn === 'H5P.BranchingScenario') {
      ((params.branchingScenario && params.branchingScenario.content) || []).forEach(function(node, idx) {
        if (!node.type) {
 return;
}
        var nLib = node.type.library || '';
        var nParams = safeJson(node.type.params) || node.type.params || {};
        var nLoc = location + ' › ' + tr('node', idx + 1);
        results = results.concat(extractAll(nLib, nParams, nLoc));
      });
      return results;
    }

    // ── H5P.Accordion ─────────────────────────────────────────────────────
    if (mn === 'H5P.Accordion') {
      (params.panels || []).forEach(function(panel, idx) {
        if (!panel.content || !panel.content.library) {
 return;
}
        var pLib = panel.content.library || '';
        var pParams = safeJson(panel.content.params) || panel.content.params || {};
        var pLoc = location + ' › ' + tr('panel', stripHtml(panel.title || idx + 1));
        results = results.concat(extractAll(pLib, pParams, pLoc));
      });
      return results;
    }

    // ── H5P.InteractiveBook: chapters are Columns ─────────────────────────
    if (mn === 'H5P.InteractiveBook') {
      (params.chapters || []).forEach(function(ch, idx) {
        var lib = (ch && ch.chapter) || ch || {};
        var cParams = safeJson(lib.params) || lib.params || {};
        var title = (lib.metadata && lib.metadata.title) || tr('page', idx + 1);
        results = results.concat(extractAll(lib.library || 'H5P.Column', cParams, location + ' › ' + stripHtml(title)));
      });
      return results;
    }

    // ── H5P.GameMap: stages hold content (elements as a list or keyed by id) ──
    if (mn === 'H5P.GameMap') {
      var vals = function(x) {
 return Array.isArray(x) ? x : x && typeof x === 'object' ? Object.keys(x).map(function(k) {
 return x[k];
}) : [];
};
      var maps = vals(params.gamemaps);
      if (params.gamemapSteps && params.gamemapSteps.gamemap) {
 maps.push(params.gamemapSteps.gamemap);
}
      maps.forEach(function(gm) {
        vals(gm && gm.elements).forEach(function(st, si) {
          var label = stripHtml(st.label || tr('stage', si + 1));
          vals(st.contentsList).forEach(function(c) {
            var ct = c && c.contentType;
            if (!ct || !ct.library) {
 return;
}
            results = results.concat(extractAll(ct.library, safeJson(ct.params) || ct.params || {}, location + ' › ' + label));
          });
        });
      });
      return results;
    }

    // ── H5P.ImageHotspots: each hotspot's content ─────────────────────────
    if (mn === 'H5P.ImageHotspots') {
      (params.hotspots || []).forEach(function(h, hi) {
        (h.content || []).forEach(function(c) {
          if (!c || !c.library) {
 return;
}
          results = results.concat(extractAll(c.library, safeJson(c.params) || c.params || {}, location + ' › ' + tr('hotspot',
              hi + 1) + (h.header ? ' "' + stripHtml(h.header) + '"' : '')));
        });
      });
      return results;
    }

    return results;
  }

  /**
   *
   * @param {*} secs
   */
  function formatTime(secs) {
    secs = Math.round(secs || 0);
    var m = Math.floor(secs / 60);
    var s = secs % 60;
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
  }

  // ─── Fetch DB metadata then build UI ──────────────────────────────────────

  /**
   * Moodle version: no REST metadata fetch needed.
   * All data comes from H5PIntegration.contents which is already parsed.
   * @param {*} ids
   * @param {*} cb
   */
  function fetchMetadata(ids, cb) {
    // In Moodle, we don't have a separate metadata endpoint.
    // Return empty array — the parsedMap data from H5PIntegration is sufficient.
    cb([]);
  }

  // ─── xAPI coverage map ───────────────────────────────────────────────────

  var XAPI_COVERAGE = {
    'H5P.MultiChoice':          {verbs: ['answered', 'completed'], interactionType: 'choice', scoring: true, completion: true,
        activityType: 'cmi.interaction'},
    'H5P.TrueFalse':            {verbs: ['answered', 'completed'], interactionType: 'true-false', scoring: true,
        completion: true, activityType: 'cmi.interaction'},
    'H5P.Blanks':               {verbs: ['answered', 'completed'], interactionType: 'fill-in', scoring: true, completion: true,
        activityType: 'cmi.interaction'},
    'H5P.SingleChoiceSet':      {verbs: ['answered', 'completed'], interactionType: 'choice', scoring: true, completion: true,
        activityType: 'cmi.interaction'},
    'H5P.DragQuestion':         {verbs: ['answered', 'completed'], interactionType: 'matching', scoring: true, completion: true,
        activityType: 'cmi.interaction'},
    'H5P.MarkTheWords':         {verbs: ['answered', 'completed'], interactionType: 'choice', scoring: true, completion: true,
        activityType: 'cmi.interaction'},
    'H5P.Summary':              {verbs: ['answered', 'completed'], interactionType: 'choice', scoring: true, completion: true,
        activityType: 'cmi.interaction'},
    'H5P.Flashcards':           {verbs: ['answered', 'completed'], interactionType: 'fill-in', scoring: true, completion: true,
        activityType: 'cmi.interaction'},
    'H5P.ImageHotspotQuestion': {verbs: ['answered', 'completed'], interactionType: 'other', scoring: true, completion: true,
        activityType: 'cmi.interaction'},
    'H5P.QuestionSet':          {verbs: ['answered', 'completed', 'passed', 'failed'], interactionType: 'compound',
        scoring: true, completion: true, activityType: 'assessment'},
    'H5P.InteractiveVideo':     {verbs: ['answered', 'completed', 'experienced', 'interacted'], interactionType: 'compound',
        scoring: true, completion: true, activityType: 'media'},
    'H5P.CoursePresentation':   {verbs: ['answered', 'completed', 'experienced'], interactionType: 'compound', scoring: true,
        completion: true, activityType: 'assessment'},
    'H5P.Column':               {verbs: ['completed', 'experienced'], interactionType: 'compound', scoring: false,
        completion: true, activityType: 'module'},
    'H5P.BranchingScenario':    {verbs: ['answered', 'completed', 'experienced'], interactionType: 'compound', scoring: true,
        completion: true, activityType: 'simulation'},
    'H5P.Accordion':            {verbs: ['experienced'], interactionType: null, scoring: false, completion: false,
        activityType: 'module'}
  };

  /**
   *
   * @param {*} mn
   */
  function buildXapiSection(mn) {
    var cov = XAPI_COVERAGE[mn];
    if (!cov) {
 return null;
}

    var wrap = el('div', 'h5p-viewer-xapi');

    var title = el('div', 'h5p-viewer-xapi-title');
    title.innerHTML = esc(tr('xapicoverage')) + ' <span class="h5p-viewer-xapi-arrow">▶</span>';

    var body = el('div', 'h5p-viewer-xapi-body');
    body.style.display = 'none';

    title.addEventListener('click', function() {
      var open = body.style.display !== 'none';
      body.style.display = open ? 'none' : '';
      title.querySelector('.h5p-viewer-xapi-arrow').textContent = open ? '▶' : '▼';
    });

    wrap.appendChild(title);

    var rows = [
      {label: tr('verbs'), value: cov.verbs.join(' · ')},
      {label: tr('interactiontype'), value: cov.interactionType || '—'},
      {label: tr('scoring'), value: cov.scoring ? '✓ ' + tr('yes') : '✗ ' + tr('no')},
      {label: tr('completion'), value: cov.completion ? '✓ ' + tr('yes') : '✗ ' + tr('no')},
      {label: tr('activitytype'), value: cov.activityType}
    ];

    rows.forEach(function(r) {
      var row = el('div', 'h5p-viewer-xapi-row');
      row.innerHTML = '<span class="h5p-viewer-label">' + esc(r.label) + ':</span> <span class="h5p-viewer-xapi-value">' +
          esc(r.value) + '</span>';
      body.appendChild(row);
    });

    wrap.appendChild(body);
    return wrap;
  }

  // ─── UI Builder ──────────────────────────────────────────────────────────

  var _qIdCounter = 0;

  /**
   *
   * @param {*} allData
   */
  function buildPanel(allData) {
    if (!allData || !allData.length) {
 return;
}
    var root = document.getElementById('h5p-viewer-root');
    if (!root) {
      // The viewer's own container, at the end of the page.
      root = document.createElement('div');
      root.id = 'h5p-viewer-root';
      document.body.appendChild(root);
    }
    root.innerHTML = '';
    root.setAttribute('aria-hidden', 'false');

    // Toggle button
    var toggle = document.createElement('button');
    toggle.id = 'h5p-viewer-toggle';
    toggle.className = 'h5p-viewer-toggle';
    toggle.title = tr('pluginname');
    toggle.innerHTML = '<span class="h5p-viewer-toggle-icon">H5P</span><span class="h5p-viewer-toggle-badge">' + allData.length +
        '</span>';
    root.appendChild(toggle);

    // Panel
    var panel = document.createElement('div');
    panel.id = 'h5p-viewer-panel';
    panel.className = 'h5p-viewer-panel h5p-viewer-panel--closed';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', tr('pluginname'));
    root.appendChild(panel);

    // Header
    var header = el('div', 'h5p-viewer-header');
    header.innerHTML = '<span class="h5p-viewer-title">' + esc(tr('pluginname')) + '</span>';
    var closeBtn = el('button', 'h5p-viewer-close');
    closeBtn.innerHTML = '&times;';
    closeBtn.title = tr('close');
    closeBtn.setAttribute('aria-label', tr('close'));
    header.appendChild(closeBtn);
    panel.appendChild(header);

    // Body
    var body = el('div', 'h5p-viewer-body');
    panel.appendChild(body);

    _qIdCounter = 0;

    if (!allData.length) {
      body.innerHTML = '<p class="h5p-viewer-empty">' + esc(tr('nocontent')) + '</p>';
    } else if (allData.length === 1) {
      body.appendChild(buildContentBlock(allData[0]));
    } else {
      // Multiple H5Ps — one tab per item
      var tabBar = el('div', 'h5p-viewer-tabs');
      var contentPanels = [];

      allData.forEach(function(item, idx) {
        var tab = el('button', 'h5p-viewer-tab');
        if (idx === 0) {
 tab.classList.add('h5p-viewer-tab--active');
}
        var shortName = item.title ||
          ((item.machine_name ? item.machine_name.replace('H5P.', '') : 'H5P') +
           (item.id ? ' #' + item.id : ''));
        tab.textContent = shortName;
        tab.title = shortName;
        tab.setAttribute('data-tab-index', String(idx));
        tabBar.appendChild(tab);

        var contentBlock = buildContentBlock(item);
        if (idx !== 0) {
 contentBlock.style.display = 'none';
}
        contentPanels.push(contentBlock);
        body.appendChild(contentBlock);
      });

      tabBar.addEventListener('click', function(e) {
        var btn = e.target.closest('.h5p-viewer-tab');
        if (!btn) {
 return;
}
        var targetIdx = parseInt(btn.getAttribute('data-tab-index'), 10);
        if (isNaN(targetIdx)) {
 return;
}
        tabBar.querySelectorAll('.h5p-viewer-tab').forEach(function(t, i) {
          t.classList.toggle('h5p-viewer-tab--active', i === targetIdx);
        });
        contentPanels.forEach(function(p, i) {
          p.style.display = i === targetIdx ? '' : 'none';
        });
      });

      panel.insertBefore(tabBar, body);
    }

    // Resize handle
    var resizeHandle = el('div', 'h5p-viewer-resize');
    panel.appendChild(resizeHandle);

    // Events
    toggle.addEventListener('click', function() {
      var closed = panel.classList.contains('h5p-viewer-panel--closed');
      panel.classList.toggle('h5p-viewer-panel--closed', !closed);
      toggle.classList.toggle('h5p-viewer-toggle--active', closed);
    });
    closeBtn.addEventListener('click', function() {
      panel.classList.add('h5p-viewer-panel--closed');
      toggle.classList.remove('h5p-viewer-toggle--active');
    });

    // Drag to move
    header.addEventListener('mousedown', function(e) {
      if (e.target === closeBtn) {
 return;
}
      var rect = panel.getBoundingClientRect();
      var startX = e.clientX,
        startY = e.clientY;
      var origLeft = rect.left,
        origTop = rect.top;
      panel.style.transition = 'none';
      panel.style.right = 'auto';
      panel.style.left = origLeft + 'px';
      panel.style.top = origTop + 'px';

      /**
       *
       * @param {*} e
       */
      function onMove(e) {
        panel.style.left = origLeft + e.clientX - startX + 'px';
        panel.style.top = origTop + e.clientY - startY + 'px';
      }
      /**
       *
       */
      function onUp() {
        panel.style.transition = '';
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
      }
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
      e.preventDefault();
    });

    // Drag to resize
    resizeHandle.addEventListener('mousedown', function(e) {
      var rect = panel.getBoundingClientRect();
      var startX = e.clientX,
        startY = e.clientY;
      var origW = rect.width,
        origH = rect.height;
      panel.style.transition = 'none';

      /**
       *
       * @param {*} e
       */
      function onMove(e) {
        panel.style.width = Math.max(280, origW + e.clientX - startX) + 'px';
        panel.style.height = Math.max(160, origH + e.clientY - startY) + 'px';
      }
      /**
       *
       */
      function onUp() {
        panel.style.transition = '';
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
      }
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
      e.preventDefault();
    });
  }

  /**
   *
   * @param {*} item
   */
  function buildContentBlock(item) {
    var block = el('section', 'h5p-viewer-content');

    // ── Content header ────────────────────────────────────────────────────
    var ch = el('div', 'h5p-viewer-content-header');
    var badge = el('span', 'h5p-viewer-badge');
    badge.innerHTML = '<span class="h5p-viewer-label">' + esc(tr('type')) + '</span> ' + esc(item.library || item.machine_name ||
        'H5P');
    ch.appendChild(badge);

    var titleWrap = el('span', 'h5p-viewer-content-title');
    titleWrap.innerHTML = '<span class="h5p-viewer-label">' + esc(tr('title')) + '</span> ' + esc(item.title || tr('untitled'));
    ch.appendChild(titleWrap);

    if (item.id) {
      var idSpan = el('span', 'h5p-viewer-content-id');
      idSpan.innerHTML = '<span class="h5p-viewer-label">' + esc(tr('id')) + '</span> ' + esc(String(item.id));
      ch.appendChild(idSpan);
    }
    block.appendChild(ch);

    // ── Secure H5P badge or question count ───────────────────────────────
    if (item.dvpSecured) {
      var secBadge = el('div', 'h5p-viewer-secured-badge');
      secBadge.innerHTML = '<span class="h5p-viewer-secured-icon">&#x1F6E1;</span> ' + esc(tr('secured'));
      block.appendChild(secBadge);
    } else if (item.questions && item.questions.length) {
      var qCount = el('div', 'h5p-viewer-question-count');
      qCount.innerHTML = '<span class="h5p-viewer-exposed-icon">&#x26A0;</span> ' + esc(tr('exposed', item.questions.length));
      block.appendChild(qCount);
    }

    // ── xAPI coverage ────────────────────────────────────────────────────
    var xapiSection = buildXapiSection(item.machine_name || machineName(item.library || ''));
    if (xapiSection) {
 block.appendChild(xapiSection);
}

    // ── Questions ─────────────────────────────────────────────────────────
    if (item.questions && item.questions.length) {
      var qSection = el('div', 'h5p-viewer-questions');
      item.questions.forEach(function(q) {
        qSection.appendChild(buildQuestionBlock(q));
      });
      block.appendChild(qSection);
    } else {
      var noQ = el('p', 'h5p-viewer-empty');
      if (item.dvpSecured) {
        noQ.textContent = tr('securednothing');
      } else if (item.childCount) {
        var unit =
          {
            'H5P.InteractiveVideo': 'interaction',
            'H5P.QuestionSet': 'question',
            'H5P.CoursePresentation': 'slide',
            'H5P.Column': 'item',
            'H5P.BranchingScenario': 'node'
          }[item.machine_name] || 'step';
        noQ.textContent = tr('count' + unit, item.childCount);
      } else {
        noQ.textContent = tr('noquestions');
      }
      block.appendChild(noQ);
    }

    return block;
  }

  /**
   *
   * @param {*} q
   */
  function buildQuestionBlock(q) {
    var qBlock = el('div', 'h5p-viewer-question');
    qBlock.id = 'h5p-insp-q-' + _qIdCounter++;
    qBlock.setAttribute('data-question-text', q.question || '');

    if (q.timestamp !== null && q.timestamp !== undefined) {
      var locEl = el('div', 'h5p-viewer-location');
      var locValue = q.timestamp === Infinity ? tr('end') : formatTime(q.timestamp);
      locEl.innerHTML = '<span class="h5p-viewer-label">' + esc(tr('time')) + '</span> ' + esc(locValue);
      qBlock.appendChild(locEl);
    }

    var typeEl = el('div', 'h5p-viewer-type');
    typeEl.innerHTML = '<span class="h5p-viewer-label">' + esc(tr('type')) + '</span> ' + esc(q.type || '—');
    qBlock.appendChild(typeEl);


    // Media image (e.g. berry image on MultiChoice)
    if (q.media) {
      var mediaEl = el('div', 'h5p-viewer-media');
      var mediaImg = document.createElement('img');
      mediaImg.src = q.media;
      mediaImg.className = 'h5p-viewer-media-img';
      mediaImg.style.maxWidth = '120px';
      mediaImg.style.borderRadius = '6px';
      mediaImg.style.margin = '4px 0 8px';
      mediaEl.appendChild(mediaImg);
      qBlock.appendChild(mediaEl);
    }

    var qText = el('div', 'h5p-viewer-question-text');
    qText.innerHTML = '<span class="h5p-viewer-label">' + esc(tr('questionlabel')) + '</span> ' + esc(q.question || '—');
    qBlock.appendChild(qText);

    if (q.answers && q.answers.length) {
      var aList = el('ul', 'h5p-viewer-answers');
      q.answers.forEach(function(a) {
        var li = document.createElement('li');
        li.className = 'h5p-viewer-answer' + (a.correct ? ' h5p-viewer-answer--correct' : '');
        var marker = a.correct ? '<span class="h5p-viewer-correct-marker" title="' + esc(tr('correct')) + '">&#10003;</span> ' :
            '<span class="h5p-viewer-wrong-marker" title="' + esc(tr('incorrect')) + '">&#10005;</span> ';

        if (a.image) {
          // Render image element instead of text
          li.innerHTML = marker;
          var ansImg = document.createElement('img');
          ansImg.src = a.image;
          ansImg.alt = a.text || '';
          ansImg.title = a.text || '';
          ansImg.className = 'h5p-viewer-answer-img';
          ansImg.style.maxWidth = '60px';
          ansImg.style.maxHeight = '60px';
          ansImg.style.borderRadius = '4px';
          ansImg.style.verticalAlign = 'middle';
          ansImg.style.marginRight = '6px';
          li.appendChild(ansImg);
          if (a.text) {
            var textSpan = document.createElement('span');
            textSpan.textContent = a.text;
            textSpan.style.verticalAlign = 'middle';
            li.appendChild(textSpan);
          }
        } else {
          li.innerHTML = marker + esc(a.text || tr('notext'));
        }

        aList.appendChild(li);
      });
      qBlock.appendChild(aList);
    }

    return qBlock;
  }

  /**
   *
   * @param {*} tag
   * @param {*} cls
   */
  function el(tag, cls) {
    var e = document.createElement(tag);
    if (cls) {
 e.className = cls;
}
    return e;
  }

  /**
   *
   * @param {*} str
   */
  function esc(str) {
    var d = document.createElement('div');
    d.textContent = str;
    return d.innerHTML;
  }

  // ─── Main ─────────────────────────────────────────────────────────────────

  /**
   *
   * @param {*} contents
   */
  function init(contents) {
    var ids = [];
    var parsedMap = {}; // Id → { questions }

    Object.keys(contents).forEach(function(cid) {
      // Cid is like "cid-42"
      var id = parseInt(cid.replace('cid-', ''), 10);
      if (!isNaN(id)) {
 ids.push(id);
}

      var c = contents[cid];
      _currentContentUrl = (contents[cid] && contents[cid].contentUrl) || '';
      var library = c.library || '';
      var params = safeJson(c.jsonContent);
      var topLoc = tr('top');
      var cTitle = c.title || (params && params.metadata && params.metadata.title) || '';

      var mn = machineName(library);
      var childCount = 0;
      if (params) {
        if (mn === 'H5P.InteractiveVideo') {
          var ivA = (params.interactiveVideo && params.interactiveVideo.assets) || {};
          childCount = (ivA.interactions || [])
            .concat(params.interactionsWithoutPauses || [])
            .concat(params.interactions || [])
            .filter(function(ia) {
              return !!ia.action;
            }).length + (params.interactiveVideo && params.interactiveVideo.summary && params.interactiveVideo.summary.task ? 1 :
                0);
        } else if (mn === 'H5P.QuestionSet') {
          childCount = (params.questions || []).length;
        } else if (mn === 'H5P.CoursePresentation') {
          childCount = ((params.presentation && params.presentation.slides) || params.slides || []).length;
        } else if (mn === 'H5P.Column') {
          childCount = (params.content || []).length;
        } else if (mn === 'H5P.BranchingScenario') {
          childCount = ((params.branchingScenario && params.branchingScenario.content) || []).length;
        }
      }

      parsedMap[id] = {
        title: cTitle,
        library: library,
        machine_name: mn,
        questions: params ? extractAll(library, params, topLoc) : [],
        childCount: childCount,
        dvpSecured: !!c.dvpSecured
      };
    });

    fetchMetadata(ids, function(dbItems) {
      var allData = ids.map(function(id) {
        var db =
          dbItems.find(function(d) {
            return d.id === id;
          }) || {};
        var parsed = parsedMap[id] || {};
        return Object.assign({}, db, {
          id: id,
          title: db.title || parsed.title,
          library: db.library || parsed.library,
          machine_name: db.machine_name || parsed.machine_name,
          questions: parsed.questions || [],
          childCount: parsed.childCount || 0,
          dvpSecured: !!parsed.dvpSecured
        });
      });
      buildPanel(
        allData.filter(function(item) {
          return !SKIP_TYPES[item.machine_name || machineName(item.library || '')];
        })
      );
    });
  }

  // ─── Start ───────────────────────────────────────────────────────────────
  // Moodle shows H5P inside a frame (/h5p/embed.php), and H5PIntegration (with every answer) lives in that frame.
  // The panel goes on the page around it: it reads H5PIntegration from the page itself and from every same-site
  // frame on it. Inside the H5P frame itself it does nothing.

  /**
   *
   */
  function insideH5PFrame() {
    try {
      return window.self !== window.top && /\/h5p\/embed\.php$/.test(window.location.pathname);
    } catch (e) {
      return true;
    }
  }

  /**
   *
   */
  function gatherContents() {
    var all = {};
    var add = function(w) {
      try {
        var integ = w.H5PIntegration;
        if (integ && integ.contents) {
          Object.keys(integ.contents).forEach(function(k) {
            all[k] = integ.contents[k];
          });
        }
      } catch (e) {
        // A frame from another site: not readable, and not H5P from this Moodle
      }
    };
    add(window);
    Array.prototype.forEach.call(document.querySelectorAll('iframe'), function(f) {
      try {
        if (f.contentWindow) {
 add(f.contentWindow);
}
      } catch (e) {
        // A frame from another site: not readable.
      }
    });
    return all;
  }

  /**
   *
   */
  function start() {
    if (insideH5PFrame()) {
 return;
}
    // The H5P frames load after the page: look until the count stops changing (or 20 s pass).
    var last = -1;
    var steady = 0;
    var tries = 0
    ;(function look() {
      var contents = gatherContents();
      var n = Object.keys(contents).length;
      steady = n > 0 && n === last ? steady + 1 : 0;
      last = n;
      if (steady >= 2) {
        init(contents);
        return;
      }
      if (++tries < 40) {
 setTimeout(look, 500);
} else if (n > 0) {
 init(contents);
}
    })();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
};
