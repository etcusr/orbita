(function () {
  'use strict';
  const paths = {
    sounds:'M2 10v4m4-8v12m4-15v18m4-12v6m4-10v14m4-9v4',
    queue:'M3 5h18M3 11h10M3 17h7m9-7v7a3 2.5 0 1 1-3-2.5h3m0-4.5 3-1',
    repeat:'m15 2 3 3-3 3m3-3H7a4 4 0 0 0-4 4v3m6 10-3-3 3-3m-3 3h11a4 4 0 0 0 4-4v-3m-10-1 1.5-1.5v5',
    next:'M19 5v14M5 5l10 7L5 19z',
    link:'m9 15 6-6m-4-3 2-2a5 5 0 0 1 7 7l-2 2m-5 5-2 2a5 5 0 0 1-7-7l2-2',
    up:'m5 15 7-7 7 7',
    timer:'M20 14a8 8 0 1 1-10-10 8.9 8.9 0 0 0 10 10ZM17 3v6m-3-3h6',
    ear:'M4 10a8 8 0 0 1 16 0c0 3-1.6 4.4-3.1 5.7-1.5 1.3-1.7 2.4-2.2 3.7A4.2 4.2 0 0 1 7 19M8.2 10a3.8 3.8 0 1 1 7.6.1M8.2 10c0 1.9 3.6 1 3.6 3.3a1.8 1.8 0 0 1-1 1.7',
    keys:'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM6 9h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M6 12.5h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M8.5 16h7',
    light:'M9.5 4c.8 5.2 2.4 7 7.5 8-5.3.8-6.7 2.6-7.5 8C8.7 14.6 7.3 13 2 12c5.1-1 6.7-2.8 7.5-8ZM19 2v6m-3-3h6m-3 11v5m-2.5-2.5h5',
    align:'M5 4v16m7-16v16m7-16v16M3 9h4m3 6h4m3-8h4',
    loop:'M20 10a6 6 0 0 0-6-6H6M9 1 6 4l3 3m-5 7a6 6 0 0 0 6 6h8m-3-3 3 3-3 3',
    tune:'M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zm7 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
    library:'M4 4v16M8 4v16m4-15v15m3-15 5 14',
    save:'M6 4a1.5 1.5 0 0 1 1.5-1.5h9A1.5 1.5 0 0 1 18 4v17l-6-4-6 4Z',
    download:'M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4M12 3v12m-5-5 5 5 5-5',
    upload:'M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4M12 15V3m-5 5 5-5 5 5',
    help:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9.3 9a2.73 2.73 0 1 1 4.36 2.17c-.9.69-1.66.99-1.66 2.36M12 16.8h.01',
    expand:'M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5',
    shrink:'M4 9h5V4m11 5h-5V4M9 20v-5H4m11 5v-5h5',
    left:'m14.5 5-7 7 7 7', right:'m9.5 5 7 7-7 7', down:'m6 9 6 6 6-6',
    back:'M3.5 5.5V11H9M4 10a8.3 8.3 0 1 1 1.6 7.3',
    forward:'M20.5 5.5V11H15m5-1a8.3 8.3 0 1 0-1.6 7.3',
    reset:'M4.5 5v14M19 5 8 12l11 7z',
    plus:'M5 12h14M12 5v14', minus:'M5 12h14', close:'M5 5l14 14M5 19 19 5',
    shuffle:'M3 6h2c6.5 0 7.5 12 14 12h2m-3 3 3-3-3-3M3 18h2c2.4 0 4.2-1.8 5-3.1m4-5.8C15.2 7.3 16.6 6 19 6h2m-3-3 3 3-3 3',
    play:'M6.5 4.6c0-1.1 1-1.6 2-1l12 7.35a1.2 1.2 0 0 1 0 2.1l-12 7.35c-1 .6-2 .1-2-1z',
    pause:'M6 4h3.8v16H6zM14.2 4H18v16h-3.8z',
    tempo:'M8.2 3h5.3L19 20H3L8.2 3zM6 15h10m-5-1 9-11m-5.1 3.2 2.4 2',
    note:'M9 17V5l11-2v12M9 9l11-2M9 17.5A3.5 2.7-15 1 1 2.2 19 3.5 2.7-15 1 1 9 17.5ZM20 15.5a3.5 2.7-15 1 1-6.8 1.5 3.5 2.7-15 1 1 6.8-1.5Z',
    speaker:'M3 9h4l5-4v14l-5-4H3zM15.5 8.5a5 5 0 0 1 0 7m3-10a9 9 0 0 1 0 13',
    mute:'M3 9h4l5-4v14l-5-4H3zM16 9l6 6m-6 0 6-6',
    space:'M3 11v2m3-6v10m3-14v18m3-15v12m3-10v8m3-7v6m3-4v2',
    eye:'M2 12c4.9-9.3 15.1-9.3 20 0-4.9 9.3-15.1 9.3-20 0zm13 0a3 3 0 1 1-6 0 3 3 0 1 1 6 0z',
    hidden:'M3 3l18 18M5.2 7.9A13 13 0 0 0 2 12c3.4 6.4 9.6 8.4 14.5 5.5m2.8-2.2A14 14 0 0 0 22 12c-3.1-5.7-8-7.9-12.6-6.9M10 10a3 3 0 0 0 4 4',
    check:'M4 12.5 9.5 18 20 6',
    trash:'M3 6h18M9 6V3h6v3m-9 0 1 15h10l1-15m-8 4v7m4-7v7',
    edit:'M16 4l4 4m-1-5a2 2 0 0 1 2 2l-1 3L8 20l-5 1 1-5L16 4Z',
    mouse:'M5.5 9a6.5 6.5 0 0 1 13 0v6a6.5 6.5 0 0 1-13 0zM12 7v3.5',
    planet:'M20 12A8 8 0 1 1 4 12a8 8 0 0 1 16 0M4 12c-2.6 2-3.3 3.6-2.8 4.6 1.2 2 7.3.8 13.2-2.6 5-2.9 8.8-6.3 8.1-7.9-.5-1-2.1-1-4.5-.6'
  };
  window.icon = function icon(name, size=20) {
    const solid = ['play','pause'].includes(name);
    return '<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="'+(solid?'currentColor':'none')+'" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="'+(solid?.65:1.65)+'"><path d="'+paths[name]+'"/></svg>';
  };
  for (const i of document.querySelectorAll('i[data-icon]')) i.outerHTML=window.icon(i.dataset.icon,Number(i.dataset.size)||20);
})();
