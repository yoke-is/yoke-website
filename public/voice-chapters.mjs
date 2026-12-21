export const VOICE_CHAPTERS = [
  { mode: 'send', title: 'Type', detail: 'The normal way to send a message. Type, then Send.' },
  { mode: 'ptt', title: 'Push to talk', detail: 'For loud places. Hold Fn while you talk; release to send.' },
  { mode: 'speak', title: 'Speak', detail: 'When it’s just you. Talk, then pause to send automatically.' },
];

/** Chapters drive the same controls as the demo instead of imitating a second composer. */
export function selectVoiceChapter(mode, voice) {
  const control = voice.querySelector(`.vc-modes button[data-mode="${mode}"]`);
  if (!control || !VOICE_CHAPTERS.some((chapter) => chapter.mode === mode)) return false;
  control.click();
  return true;
}

export function installVoiceChapters(document) {
  const section = document.getElementById('voice');
  const host = section?.querySelector('.demo-host');
  const voice = host?.shadowRoot?.querySelector('[data-demo="voice"]');
  const figure = section?.querySelector('figure');
  const modes = voice?.querySelector('.vc-modes');
  if (!voice || !figure || !modes || section.querySelector('.voice-chapters')) return;
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = '/voice-chapters.css';
  document.head.append(style);
  const chapters = document.createElement('nav');
  chapters.className = 'voice-chapters';
  chapters.setAttribute('aria-label', 'Talk to your swarm demo chapters');
  const caption = document.createElement('p');
  caption.className = 'voice-chapter-caption';
  caption.id = 'voice-chapter-caption';
  caption.setAttribute('aria-live', 'polite');
  const buttons = VOICE_CHAPTERS.map((chapter, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = `${i + 1}. ${chapter.title}`;
    button.setAttribute('aria-describedby', caption.id);
    button.dataset.mode = chapter.mode;
    button.addEventListener('click', () => selectVoiceChapter(chapter.mode, voice));
    chapters.append(button);
    return button;
  });
  const sync = () => {
    const mode = voice.querySelector('.vc-modes button[aria-pressed="true"]')?.dataset.mode;
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
    caption.textContent = VOICE_CHAPTERS.find((chapter) => chapter.mode === mode)?.detail ?? '';
  };
  // Direct interaction with the composer keeps the chapter selection honest too.
  new MutationObserver(sync).observe(modes, { subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });
  figure.append(chapters, caption);
  sync();
}
