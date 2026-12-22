// The words of the tool's own pages, the video page and the recording page, in English and in
// Ukrainian. A switch in each page's head picks the language and keeps it in
// .local/preferences.json; until someone picks one, a page follows the browser's language. The
// videos themselves, their narration and the chat are not here: the assistant writes those in the
// language the user asks for.

import type { IncomingMessage, ServerResponse } from "node:http";
import { readPrefs, writePrefs } from "./voice.ts";

export type UiLang = "en" | "uk";
export const UI_LANGS: UiLang[] = ["en", "uk"];

/** The words for one count: "1 version", "3 versions"; Ukrainian has three forms. */
interface Plural {
  one: string;
  few: string;
  many: string;
}

/**
 * Everything the pages say, in one language. Both languages fill the same shape, and a test
 * checks that none of them leaves a word out. `{name}` marks a value the page puts in.
 */
export interface UiText {
  /** The language's own name and its short label on the switch. */
  name: string;
  short: string;
  /** The switch's own name, for a screen reader. */
  switchLabel: string;
  theme: { label: string; light: string; dark: string };
  dialogClose: string;
  gallery: {
    title: string;
    newTitle: string;
    mark: string;
    versionBadge: string;
    sub: string;
    whereBefore: string;
    whereAfter: string;
    openFolder: string;
    hint: string;
    hintExample: string;
    empty: string;
    emptyHint: string;
    notTried: string;
    inTheChat: string;
    versions: Plural;
    isNew: string;
    style: string;
    rich: string;
    vertical: string;
    subtitles: string;
    draft: string;
    length: string;
    size: string;
    megabytes: string;
    made: string;
    today: string;
    yesterday: string;
    months: string[];
    ownVoice: string;
    noVoice: string;
    cloned: string;
    showInFolder: string;
    recordVoice: string;
    recordVoiceTitle: string;
    interactive: string;
    interactiveTitle: string;
    slides: string;
    slidesTitle: string;
    make: string;
    makeTitle: string;
    making: string;
    madeWait: string;
    revealFailed: string;
    makeFailed: string;
    serverGone: string;
  };
  recorder: {
    title: string;
    mark: string;
    sub: string;
    micLevel: string;
    done: string;
    record: string;
    stop: string;
    play: string;
    previous: string;
    next: string;
    space: string;
    autoNext: string;
    lines: string;
    status: { ok: string; stale: string; missing: string };
    sampleWhere: string;
    where: string;
    progress: string;
    savingLast: string;
    noMic: string;
    timer: string;
    quiet: string;
    tooShort: string;
    saveFailed: string;
    aimLonger: string;
    saved: string;
    finishTitle: string;
    finishBody: string;
    finishConfirm: string;
    keepRecording: string;
    allSet: string;
    allSetBody: string;
    toVideo: string;
    pause: string;
    restore: string;
    restored: string;
    autoPlay: string;
    retakeArmed: string;
    processing: string;
    silent: string;
    trimmed: string;
    levelled: string;
    clipped: string;
    quietTake: string;
    waveLabel: string;
    noTake: string;
    loadingWave: string;
    savedToast: string;
    cameraView: string;
    cameraInfo: string;
    noCamera: string;
    softCamera: string;
    guide: string;
    cameraKept: string;
    recBadge: string;
    aiTag: string;
    aiTake: string;
    aiPlay: string;
    aiFirst: string;
    aiListening: string;
    aiNone: string;
    aiMake: string;
    aiMaking: string;
    aiFailed: string;
    aiVoice: string;
    aiWaveLabel: string;
    yourTake: string;
    compareTitle: string;
    compareEmpty: string;
    compareNoAi: string;
    compareWorking: string;
    compareFailed: string;
    compareSame: string;
    compareHint: string;
    compareNote: string;
    paceSame: string;
    paceSlower: string;
    paceFaster: string;
    pausesNone: string;
    pausesSame: string;
    pausesDiffer: string;
    pitchClose: string;
    pitchFlatter: string;
    pitchLivelier: string;
    pitchDifferent: string;
    flagSlow: string;
    flagFast: string;
    flagHigh: string;
    flagLow: string;
    flagRise: string;
    flagFall: string;
    flagLoud: string;
    flagSoft: string;
    pauseMissing: string;
    pauseExtra: string;
    graphLabel: string;
    legendAi: string;
    legendYou: string;
  };
}

export const UI_TEXT: Record<UiLang, UiText> = {
  en: {
    name: "English",
    short: "EN",
    switchLabel: "Language of the page",
    theme: { label: "Dark theme", light: "Light", dark: "Dark" },
    dialogClose: "Close",
    gallery: {
      title: "Videos",
      newTitle: "(new) Videos",
      mark: "Reload the video page",
      versionBadge: "The version of the video helper",
      sub: "Made on this computer. Nothing here is uploaded.",
      whereBefore: "Your videos are saved on this computer, in",
      whereAfter: ", one folder per video.",
      openFolder: "Open the folder",
      hint: "To keep one version or change something, tell the assistant in the chat, for example:",
      hintExample: "\"Keep the Lively one, but slower\"",
      empty: "No videos yet.",
      emptyHint: "Ask the assistant in the chat to make one.",
      notTried: "Not tried yet",
      inTheChat: "In the chat:",
      versions: { one: "version", few: "versions", many: "versions" },
      isNew: "New",
      style: "{name} style",
      rich: "Rich",
      vertical: "Vertical 9:16",
      subtitles: "Subtitles",
      draft: "Draft quality",
      length: "Length",
      size: "Size",
      megabytes: "MB",
      made: "Made",
      today: "Today",
      yesterday: "Yesterday",
      months: "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" "),
      ownVoice: "Own voice",
      noVoice: "No voice",
      cloned: "{name} (cloned)",
      showInFolder: "Show in folder",
      recordVoice: "Record the voice",
      recordVoiceTitle: "Read the narration line by line, with as many takes as you like",
      interactive: "Interactive page",
      interactiveTitle: "One HTML file with a player and a presentation mode",
      slides: "Slides (PPTX)",
      slidesTitle: "PowerPoint slides with editable text and the narration in the notes",
      make: "Make slides and page",
      makeTitle: "PowerPoint slides and one HTML page with a player, made from this video",
      making: "Making the slides and the page, about 15 seconds",
      madeWait: "Done. The buttons show when the video stops.",
      revealFailed: "Could not open the folder: ",
      makeFailed: "Could not make them: ",
      serverGone: "The video page server is not running. To start it again, ask the assistant to show your videos, or run {cli} gallery.",
    },
    recorder: {
      title: "Recording",
      mark: "Reload the recording page",
      sub: "Your takes stay on this computer.",
      micLevel: "Microphone level",
      done: "Done",
      record: "Record",
      stop: "Stop",
      play: "Play",
      previous: "Previous",
      next: "Next",
      space: "Space",
      autoNext: "Go to the next line after a take",
      lines: "Lines",
      status: { ok: "recorded", stale: "text changed, record again", missing: "not recorded" },
      sampleWhere: "Read this text at a calm pace",
      where: "{id} · scene {scene} · line {n} of {total}",
      progress: "{n} of {total} recorded",
      savingLast: "Saving the last take, one moment.",
      noMic: "No microphone access ({error}). Allow the microphone for this page and try again.",
      timer: "REC {s} s",
      quiet: "I hear almost nothing. Check the microphone icon in the address bar.",
      tooShort: "That take was too short, so I did not keep it.",
      saveFailed: "Saving failed: ",
      aimLonger: " Aim for 15 to 30 seconds for a good copy of the voice.",
      saved: "Saved {id} ({s} s).",
      finishTitle: "Finish anyway?",
      finishBody: "{open} of {total} are not recorded yet.",
      finishConfirm: "Finish anyway",
      keepRecording: "Keep recording",
      allSet: "All set",
      allSetBody: "You can close this tab and go back to the chat.",
      toVideo: "Video page",
      pause: "Pause",
      restore: "Bring back the earlier take",
      restored: "The earlier take is back. Press again to swap back.",
      autoPlay: "Play each take right after recording",
      retakeArmed: "This line is recorded already. Press Space again to record over it; the old take is kept.",
      processing: "Processing the take.",
      silent: "I heard no speech in that take, so the line keeps the take it had.",
      trimmed: "Silence trimmed ({s} s), loudness evened out.",
      levelled: "Loudness evened out.",
      clipped: "The take is distorted, it was too loud. Move back from the microphone a little and record again.",
      quietTake: "The take is very quiet, so the noise got louder with it. Speak closer to the microphone.",
      waveLabel: "The take, {s} s. Click or drag on it to listen from that point.",
      noTake: "No take yet. Press Record or Space and read the text above.",
      loadingWave: "Loading the take.",
      savedToast: "Takes saved: {n} of {total} lines recorded. Tell the chat to render the video with your voice.",
      cameraView: "Camera",
      cameraInfo: "Camera {w}×{h}, {fps} fps",
      noCamera: "No camera access ({error}). Allow the camera and the microphone for this page, then reload it.",
      softCamera: "The camera gives {w}×{h}, so a vertical video cut from it is only {cw} pixels wide and looks soft. Pick the webcam's 4K mode, or record on a phone.",
      guide: "What a vertical video keeps",
      cameraKept: "Picture and voice kept as recorded; the build cuts both to the words.",
      recBadge: "REC",
      aiTag: "AI",
      aiTake: "AI take",
      aiPlay: "Play the AI take",
      aiFirst: "Play the AI take before each recording",
      aiListening: "Listen to the AI take, then read the line. Press Record to start now.",
      aiNone: "No AI take of this line yet.",
      aiMake: "Speak the lines with the AI voice",
      aiMaking: "Speaking the lines with {voice}. This takes a moment.",
      aiFailed: "The AI voice could not speak the lines: {error}",
      aiVoice: "AI voice: {voice}",
      aiWaveLabel: "The AI take, {s} s. Click or drag on it to listen from that point.",
      yourTake: "You",
      compareTitle: "How your take differs from the AI take",
      compareEmpty: "Read the line, and this shows where you differ from the AI take.",
      compareNoAi: "There is no AI take to compare with yet.",
      compareWorking: "Comparing the two takes.",
      compareFailed: "The two takes could not be compared: {error}",
      compareSame: "Your take is close to the AI take. Nothing stands out.",
      compareHint: "Click a word to hear the AI say it, then you.",
      compareNote: "A guide for the ear: it compares timing, pitch and loudness, not words. Your ear decides.",
      paceSame: "Pace: the same as the AI",
      paceSlower: "Pace: {percent}% slower than the AI",
      paceFaster: "Pace: {percent}% faster than the AI",
      pausesNone: "Pauses: none, as with the AI",
      pausesSame: "Pauses: as the AI makes them",
      pausesDiffer: "Pauses: {missing} missing, {extra} extra",
      pitchClose: "Intonation: close to the AI's",
      pitchFlatter: "Intonation: flatter than the AI's",
      pitchLivelier: "Intonation: livelier than the AI's",
      pitchDifferent: "Intonation: differs from the AI's",
      flagSlow: "You take longer on “{word}” than the AI does.",
      flagFast: "You rush “{word}”: the AI takes more time on it.",
      flagHigh: "The AI's voice is higher on “{word}”.",
      flagLow: "The AI's voice is lower on “{word}”.",
      flagRise: "The AI's voice rises on “{word}” more than yours.",
      flagFall: "The AI's voice falls on “{word}” more than yours.",
      flagLoud: "The AI leans on “{word}” more than you do.",
      flagSoft: "You lean on “{word}” more than the AI does.",
      pauseMissing: "The AI pauses here, you do not.",
      pauseExtra: "You pause here, the AI does not.",
      graphLabel: "Pitch of the AI take and of yours, along the AI take",
      legendAi: "AI",
      legendYou: "You",
    },
  },
  uk: {
    name: "Українська",
    short: "УКР",
    switchLabel: "Мова сторінки",
    theme: { label: "Темна тема", light: "Світла", dark: "Темна" },
    dialogClose: "Закрити",
    gallery: {
      title: "Відео",
      newTitle: "(нове) Відео",
      mark: "Оновити сторінку з відео",
      versionBadge: "Версія відео-помічника",
      sub: "Зроблено на цьому комп’ютері. Звідси нічого не завантажується в інтернет.",
      whereBefore: "Ваші відео збережено на цьому комп’ютері, у",
      whereAfter: ", по одній теці на відео.",
      openFolder: "Відкрити теку",
      hint: "Щоб залишити одну версію або щось змінити, напишіть асистентові в чаті, наприклад:",
      hintExample: "«Залиш Lively, але повільніше»",
      empty: "Відео ще немає.",
      emptyHint: "Попросіть асистента в чаті зробити перше.",
      notTried: "Ще не пробували",
      inTheChat: "У чаті:",
      versions: { one: "версія", few: "версії", many: "версій" },
      isNew: "Нове",
      style: "Стиль {name}",
      rich: "Rich, 60 кадрів",
      vertical: "Вертикальне 9:16",
      subtitles: "Субтитри",
      draft: "Чорнова якість",
      length: "Тривалість",
      size: "Розмір",
      megabytes: "МБ",
      made: "Зроблено",
      today: "Сьогодні",
      yesterday: "Учора",
      months: "січ лют бер кві тра чер лип сер вер жов лис гру".split(" "),
      ownVoice: "Власний голос",
      noVoice: "Без голосу",
      cloned: "{name} (клон)",
      showInFolder: "Показати в теці",
      recordVoice: "Записати голос",
      recordVoiceTitle: "Прочитати текст рядок за рядком, скільки завгодно дублів",
      interactive: "Інтерактивна сторінка",
      interactiveTitle: "Один HTML-файл із плеєром і режимом презентації",
      slides: "Слайди (PPTX)",
      slidesTitle: "Слайди PowerPoint з текстом, який можна змінити, і текстом диктора в нотатках",
      make: "Зробити слайди й сторінку",
      makeTitle: "Слайди PowerPoint і HTML-сторінка з плеєром, зроблені з цього відео",
      making: "Роблю слайди й сторінку, це близько 15 секунд",
      madeWait: "Готово. Кнопки з’являться, коли відео зупиниться.",
      revealFailed: "Не вдалося відкрити теку: ",
      makeFailed: "Не вдалося їх зробити: ",
      serverGone: "Сервер сторінки з відео не працює. Щоб запустити його знову, попросіть асистента показати ваші відео або виконайте {cli} gallery.",
    },
    recorder: {
      title: "Запис",
      mark: "Оновити сторінку запису",
      sub: "Ваші записи лишаються на цьому комп’ютері.",
      micLevel: "Рівень мікрофона",
      done: "Готово",
      record: "Записати",
      stop: "Стоп",
      play: "Слухати",
      previous: "Назад",
      next: "Далі",
      space: "Пробіл",
      autoNext: "Після запису переходити до наступного рядка",
      lines: "Рядки",
      status: { ok: "записано", stale: "текст змінився, запишіть знову", missing: "не записано" },
      sampleWhere: "Прочитайте цей текст у спокійному темпі",
      where: "{id} · сцена {scene} · рядок {n} з {total}",
      progress: "Записано {n} з {total}",
      savingLast: "Зберігаю останній запис, хвилинку.",
      noMic: "Немає доступу до мікрофона ({error}). Дозвольте мікрофон для цієї сторінки й спробуйте ще раз.",
      timer: "ЗАПИС {s} с",
      quiet: "Майже нічого не чути. Перевірте значок мікрофона в адресному рядку.",
      tooShort: "Запис закороткий, тому його не збережено.",
      saveFailed: "Не вдалося зберегти: ",
      aimLonger: " Для доброї копії голосу записуйте від 15 до 30 секунд.",
      saved: "Збережено {id} ({s} с).",
      finishTitle: "Усе одно завершити?",
      finishBody: "Ще не записано {open} з {total}.",
      finishConfirm: "Усе одно завершити",
      keepRecording: "Записувати далі",
      allSet: "Готово",
      allSetBody: "Можна закрити цю вкладку й повернутися в чат.",
      toVideo: "Сторінка відео",
      pause: "Пауза",
      restore: "Повернути попередній дубль",
      restored: "Попередній дубль повернуто. Натисніть ще раз, щоб поміняти назад.",
      autoPlay: "Після запису одразу прослуховувати",
      retakeArmed: "Цей рядок уже записано. Натисніть пробіл ще раз, щоб перезаписати; старий дубль збережеться.",
      processing: "Обробляю дубль.",
      silent: "У дублі не чути мови, тому рядок лишає попередній дубль.",
      trimmed: "Тишу обрізано ({s} с), гучність вирівняно.",
      levelled: "Гучність вирівняно.",
      clipped: "Дубль хрипить від перевантаження. Відсуньтеся трохи від мікрофона й запишіть ще раз.",
      quietTake: "Дубль дуже тихий, тому разом із голосом став гучнішим шум. Говоріть ближче до мікрофона.",
      waveLabel: "Дубль, {s} с. Натисніть або ведіть по ньому, щоб слухати з цього місця.",
      noTake: "Дубля ще немає. Натисніть «Записати» або пробіл і прочитайте текст вище.",
      loadingWave: "Завантажую дубль.",
      savedToast: "Дублі збережено: записано {n} з {total} рядків. Попросіть у чаті відрендерити відео з вашим голосом.",
      cameraView: "Камера",
      cameraInfo: "Камера {w}×{h}, {fps} кадр/с",
      noCamera: "Немає доступу до камери ({error}). Дозвольте цій сторінці камеру й мікрофон, потім оновіть її.",
      softCamera: "Камера дає {w}×{h}, тож вертикальне відео з неї матиме лише {cw} пікселів завширшки і буде розмитим. Увімкніть режим 4K вебкамери або запишіть на телефон.",
      guide: "Що лишиться у вертикальному відео",
      cameraKept: "Картинку й голос збережено як є; збірка лишить з них тільки слова.",
      recBadge: "ЗАПИС",
      aiTag: "ШІ",
      aiTake: "Дубль ШІ",
      aiPlay: "Слухати дубль ШІ",
      aiFirst: "Перед кожним записом програвати дубль ШІ",
      aiListening: "Послухайте дубль ШІ, а потім прочитайте рядок. Натисніть «Записати», щоб почати зараз.",
      aiNone: "Дубля ШІ для цього рядка ще немає.",
      aiMake: "Озвучити рядки голосом ШІ",
      aiMaking: "Озвучую рядки голосом {voice}. Це займе хвилину.",
      aiFailed: "Голос ШІ не зміг озвучити рядки: {error}",
      aiVoice: "Голос ШІ: {voice}",
      aiWaveLabel: "Дубль ШІ, {s} с. Натисніть або ведіть по ньому, щоб слухати з цього місця.",
      yourTake: "Ви",
      compareTitle: "Чим ваш дубль відрізняється від дубля ШІ",
      compareEmpty: "Прочитайте рядок, і тут буде видно, де ви відрізняєтеся від дубля ШІ.",
      compareNoAi: "Дубля ШІ для порівняння ще немає.",
      compareWorking: "Порівнюю два дублі.",
      compareFailed: "Не вдалося порівняти дублі: {error}",
      compareSame: "Ваш дубль близький до дубля ШІ. Нічого не впадає в око.",
      compareHint: "Натисніть на слово, щоб почути, як його каже ШІ, а потім ви.",
      compareNote: "Орієнтир для вуха: порівнюються темп, висота голосу й гучність, а не слова. Остаточно вирішує ваше вухо.",
      paceSame: "Темп: такий самий, як у ШІ",
      paceSlower: "Темп: на {percent}% повільніше, ніж у ШІ",
      paceFaster: "Темп: на {percent}% швидше, ніж у ШІ",
      pausesNone: "Паузи: немає, як і в ШІ",
      pausesSame: "Паузи: як у ШІ",
      pausesDiffer: "Паузи: бракує {missing}, зайвих {extra}",
      pitchClose: "Інтонація: близька до інтонації ШІ",
      pitchFlatter: "Інтонація: рівніша, ніж у ШІ",
      pitchLivelier: "Інтонація: жвавіша, ніж у ШІ",
      pitchDifferent: "Інтонація: відрізняється від інтонації ШІ",
      flagSlow: "Ви довше тягнете «{word}», ніж ШІ.",
      flagFast: "Ви поспішаєте на «{word}»: ШІ витрачає на нього більше часу.",
      flagHigh: "У ШІ голос вищий на «{word}».",
      flagLow: "У ШІ голос нижчий на «{word}».",
      flagRise: "У ШІ голос на «{word}» йде вгору більше, ніж у вас.",
      flagFall: "У ШІ голос на «{word}» йде вниз більше, ніж у вас.",
      flagLoud: "ШІ наголошує на «{word}» сильніше, ніж ви.",
      flagSoft: "Ви наголошуєте на «{word}» сильніше, ніж ШІ.",
      pauseMissing: "Тут ШІ робить паузу, а ви ні.",
      pauseExtra: "Тут пауза у вас, а в ШІ її немає.",
      graphLabel: "Висота голосу ШІ та вашого вздовж дубля ШІ",
      legendAi: "ШІ",
      legendYou: "Ви",
    },
  },
};

/** Puts values into the `{name}` places of a text. */
export function fill(text: string, values: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (all, key: string) => (key in values ? String(values[key]) : all));
}

/** The word for a count: 1 version, 21 versions; 1 версія, 3 версії, 5 версій, 21 версія. */
export function plural(lang: UiLang, n: number, words: Plural): string {
  if (lang === "en") return n === 1 ? words.one : words.many;
  const ten = n % 10;
  const hundred = n % 100;
  if (ten === 1 && hundred !== 11) return words.one;
  if (ten >= 2 && ten <= 4 && (hundred < 12 || hundred > 14)) return words.few;
  return words.many;
}

/**
 * The language a page speaks: the one picked on a page's switch, or else the first of the
 * browser's languages that the pages know, or else English.
 */
export function pickLang(saved: unknown, acceptLanguage = ""): UiLang {
  if (UI_LANGS.includes(saved as UiLang)) return saved as UiLang;
  for (const part of acceptLanguage.split(",")) {
    const code = part.split(";")[0]!.trim().toLowerCase().split("-")[0];
    if (UI_LANGS.includes(code as UiLang)) return code as UiLang;
  }
  return "en";
}

/** The language for a page request: the switch's choice on this computer, or the browser's. */
export function uiLang(req: IncomingMessage): UiLang {
  return pickLang(readPrefs().uiLang, req.headers["accept-language"]);
}

/** Keeps the language picked on a page's switch, for both pages. False for a language we do not have. */
export function saveUiLang(lang: unknown): boolean {
  if (!UI_LANGS.includes(lang as UiLang)) return false;
  writePrefs({ ...readPrefs(), uiLang: lang as UiLang });
  return true;
}

/** POST /api/ui-lang with {"lang": "uk"}: keeps the choice; 204, or 400 for a language we do not have. */
export function receiveUiLang(req: IncomingMessage, res: ServerResponse): void {
  let body = "";
  req.on("data", (c) => (body += c).length > 1000 && req.destroy());
  req.on("end", () => {
    let ok = false;
    try {
      ok = saveUiLang(JSON.parse(body || "{}").lang);
    } catch {
      // Not JSON: a bad request like any other.
    }
    res.writeHead(ok ? 204 : 400, { "cache-control": "no-store" });
    res.end();
  });
}

/**
 * The language switch in a page's head: the kit's segmented control, each language named in its
 * own language. The page's script sends a choice to POST /api/ui-lang and reloads (wireLangSwitch).
 */
export function langSwitch(lang: UiLang): string {
  const segments = UI_LANGS.map((l) => {
    const t = UI_TEXT[l];
    return `<label class="wb-segment" title="${t.name}" lang="${l}"><input type="radio" name="ui-lang" value="${l}" aria-label="${t.name}"${l === lang ? " checked" : ""}><span>${t.short}</span></label>`;
  }).join("");
  return `<div class="wb-segmented" style="--count: ${UI_LANGS.length}" role="radiogroup" aria-label="${UI_TEXT[lang].switchLabel}" data-ui-lang>${segments}</div>`;
}

/** The page script that makes the switch work: keep the choice, then draw the page again in it. */
export const wireLangSwitch = `
      for (const input of document.querySelectorAll("[data-ui-lang] input")) {
        input.addEventListener("change", async () => {
          try {
            await fetch("/api/ui-lang", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lang: input.value }) });
          } finally {
            location.reload();
          }
        });
      }`;
