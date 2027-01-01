// Run from the project root using swift -swift-version 6 tests/SmokeWebKit.swift
// Both the packaged app and its exported postcard run in isolated, invisible views.
import Cocoa
import WebKit

@MainActor
final class LocalCheck: NSObject, WKNavigationDelegate {
    // Optional single-file benchmark: --frames [path/to/index.html]
    private let benchmark = CommandLine.arguments.dropFirst().first == "--frames"
    private var web: WKWebView?
    private var postcard = false
    // A detached WKWebView interrupts a real AudioContext before its first
    // frame. Keep the view attached without exposing or focusing its window.
    private let host: NSPanel = {
        let panel = NSPanel(contentRect: NSRect(x:0, y:0, width:1280, height:800),
                            styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        panel.alphaValue = 0
        panel.ignoresMouseEvents = true
        panel.hidesOnDeactivate = false
        panel.hasShadow = false
        panel.isReleasedWhenClosed = false
        return panel
    }()

    // Silence only the real-time output in these two documents. Keep the actual
    // audio clock, instrument graph and scheduled buffer sources. An offline
    // context never reaches speakers and must produce a non-silent WAV.
    private static let setup = """
    (() => {
      const probe = window.probe = {faults:[], gates:[], starts:[], notes:[]};
      addEventListener('error', event => probe.faults.push(event.message));
      addEventListener('unhandledrejection', event => probe.faults.push(String(event.reason)));
      const connect = AudioNode.prototype.connect;
      function quiet(target, ...args) {
        if (this.context instanceof AudioContext && target === this.context.destination) {
          const gate = this.context.createGain();
          gate.gain.value = 0;
          connect.call(gate, target);
          connect.call(this, gate, ...args);
          probe.gates.push(gate);
          return target;
        }
        return connect.call(this, target, ...args);
      }
      AudioNode.prototype.connect = quiet;
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function(...args) {
        const result = start.apply(this, args);
        if (this.context instanceof AudioContext) probe.starts.push(args[0]);
        return result;
      };
      probe.silent = AudioNode.prototype.connect === quiet;
    })();
    """

    // The local phone-sized benchmark uses a real (silenced) WAV player.
    // WebKit runs on the Mac. The viewport and reported DPR only affect layout.
    private static let mobileSetup = """
    (() => {
      Object.defineProperty(window, 'devicePixelRatio', {configurable:true, get:()=>3});
      const p=HTMLMediaElement.prototype, play=p.play;
      const mute=Object.getOwnPropertyDescriptor(p,'muted');
      Object.defineProperty(p,'muted',{...mute,set(){mute.set.call(this,true)}});
      probe.plays=0;
      p.play=function(...args) {
        this.defaultMuted=this.muted=true;
        if(!this.muted || this.src && !this.src.startsWith('blob:'))throw Error('Expected silent local media');
        probe.plays++;
        return play.apply(this,args);
      };
    })();
    """

    private static let transition = """
    const $ = id => document.getElementById(id);
    if(!probe.silent || innerWidth!==402 || innerHeight!==637 || document.hidden)
      throw Error('Expected a visible phone-sized document with silent output');
    const scene=OrbitaScene.prototype,draw=scene.draw,frames=[];
    let previous=0;
    scene.draw=function(...args) {
      const now=performance.now(),dt=now-previous;
      previous=now;
      const result=draw.apply(this,args);
      if(dt>0)frames.push({name:this.scene,time:now,gap:dt,work:performance.now()-now});
      return result;
    };
    const deadline=performance.now()+32000;
    $('listen-start').click();
    while(($('orbita-media')?.currentTime||0)<12.85) {
      if(performance.now()>deadline || probe.faults.length || !$('sound-recovery').hidden)
        throw Error('Playback stopped '+probe.faults.join(' '));
      await new Promise(resolve=>setTimeout(resolve,21));
    }
    const audio=$('orbita-media');
    if(probe.plays!==1 || audio.paused || !audio.muted || !audio.currentSrc.startsWith('blob:') ||
       probe.faults.length || $('film-cover').getAttribute('aria-expanded')!=='false')
      throw Error('Unexpected player or controls '+probe.faults.join(' '));
    const at=frames.findIndex(x=>x.name==='orbits');
    if(at<1 || frames[at-1].name!=='rise')throw Error('Missing transition');
    const cut=frames[at].time;
    const summarize=rows=>{
      const gaps=rows.map(x=>x.gap).sort((a,b)=>a-b);
      return {frames:rows.length,p95:gaps[Math.floor((gaps.length-1)*.95)],worst:gaps.at(-1),
              longestDraw:Math.max(...rows.map(x=>x.work))};
    };
    const before=frames.slice(0,at).filter(x=>x.time>cut-8100);
    const after=frames.slice(at).filter(x=>x.time<cut+1900);
    if(!before.length || !after.length || before[0].time>cut-7600 || after.at(-1).time<cut+1600)
      throw Error('Incomplete frame sample');
    const data={build:location.pathname.split('/').pop(),seconds:audio.currentTime,plays:probe.plays,
                sheet:OrbitaMiniatures.image.constructor.name,before:summarize(before),
                arrival:summarize(after),firstDraw:frames[at].work};
    $('play').click();
    return JSON.stringify(data);
    """

    private static let common = """
    const $ = id => document.getElementById(id);
    const assert = (cond, msg) => {
      if (!cond || probe.faults.length) throw new Error([msg, ...probe.faults].join(' · '));
    };
    assert(probe.silent, 'Missing silent output');
    const until = async (test, msg) => {
      const end = performance.now() + 9000;
      while (!test()) {
        const ctx = probe.gates[0]?.context;
        assert(performance.now() < end, msg + ' (timed out, ' +
          [document.visibilityState, ctx?.state, ctx?.currentTime, probe.starts.length, probe.notes.length, $('notice')?.textContent].join(' ') + ')');
        await new Promise(resolve => setTimeout(resolve, 20));
      }
    };
    const play = OrbitaAudio.prototype.play;
    OrbitaAudio.prototype.play = function(event, ...args) {
      const count = probe.starts.length;
      const result = play.call(this, event, ...args);
      if (probe.starts.length > count) {
        probe.notes.push({...event, start:probe.starts.at(-1)});
        probe.ctx = this.ctx;
      }
      return result;
    };
    const key = (type, code, key, repeat=false) => {
      const event = new KeyboardEvent(type, {code,key,repeat,bubbles:true,cancelable:true});
      document.body.dispatchEvent(event);
      return event.defaultPrevented;
    };
    const ids = events => events.map(e => e.id).sort().join();
    const chord = first => {
      const keys = [first, ['Digit3','3'], ['Numpad5','5']];
      for (const pair of keys) assert(key('keydown', ...pair), 'Unhandled key ' + pair[0]);
      key('keydown', ...first, true);
      const held = () => [...document.querySelectorAll('#pads .held')].map(b => b.dataset.index).join();
      assert(held() === '0,2,4', 'Chord held');
      for (const pair of keys) key('keyup', ...pair);
      assert(!held(), 'Keys released');
    };
    const checkOutput = () => assert(
      probe.gates.length && probe.gates.every(node => node.gain.value === 0), 'Silent real-time output');
    await document.fonts.ready;
    const count = $('queue-open') ? 8 : 6;
    assert($('bodies').children.length === count && $('pads').children.length === count, 'Planets and pads');
    assert(document.fonts.check('16px Manrope') && document.fonts.check('32px Prata'), 'Typefaces');
    await until(() => $('sky').width >= 1280 && $('bodies').firstChild.style.transform,
      'Canvas and first animation frame');
    """

    private static let instrument = """
    const draft = () => JSON.parse(localStorage.getItem('orbita.v1.draft')).score;
    const save = name => {
      $('save').click();
      assert($('dialog').open, 'Save dialog');
      $('save-name').value = name;
      $('save-name').dispatchEvent(new Event('input'));
      $('commit').click();
      assert($('title').textContent === name && !$('dialog').open, 'Local save');
    };
    assert($('title').textContent === 'Ночная линия', 'Night Line on first launch');
    if ($('play').getAttribute('aria-label') === 'Пауза') $('play').click();
    $('queue-open').click();
    assert($('q-night').getAttribute('aria-pressed') === 'true' &&
      $('q-items').children.length === 5 && $('q-duration').textContent === '1:23', 'Night Line queue');
    $('q-prev').click();
    assert($('q-title').textContent === 'Прилив', 'Night Line wraps backwards');
    $('q-all').click();
    assert($('q-items').children.length === 9 && $('title').textContent === 'Тихая вода', 'Both albums');
    $('q-album').click();
    assert($('q-items').children.length === 6, 'First album');
    $('q-play').click();
    await until(()=>$('play').getAttribute('aria-label') === 'Пауза', 'Listening');
    $('q-seek').value = '53.10';
    $('q-seek').dispatchEvent(new Event('input'));
    await until(()=>$('q-title').textContent === 'Бумажный змей', 'Next track');
    $('q-play').click();
    $('q-windows').click();
    assert($('q-items').children.length === 3 && $('q-title').textContent === 'Синие окна', 'Blue Windows');
    $('q-view').click();
    assert($('q-view').getAttribute('aria-expanded') === 'true' &&
      $('q-art').width === 512 && $('q-voices').textContent.includes('Вибрафон'), 'Full cover');
    $('q-next').click();
    assert($('q-title').textContent === 'Над крышами' && $('q-voices').textContent.includes('Флейта'), 'Cover change');
    $('dismiss').click();
    $('instruments').click();
    assert($('sound-list').children.length === 20, 'Twenty instruments');
    assert($('sound-sets').children.length === 8 &&
      $('sound-set-6').textContent === 'Латина' && $('sound-set-7').textContent === 'Ноктюрн', 'Eight ensembles');
    probe.notes.length = 0;
    const voices = Array.from({length:20}, (_,i)=>i);
    for (const voice of voices) $('sound-'+voice).click();
    await until(()=>probe.notes.length >= voices.length, 'Instrument previews');
    assert(probe.notes.map(n=>n.voice).join() === voices.join(), 'Preview voices');
    probe.notes.length = 0;
    $('sound-set-2').click();
    $('sound-compare').click();
    assert($('sound-apply').disabled, 'Compare with original');
    $('sound-compare').click();
    await until(()=>probe.notes.length >= 3, 'Octet and comparison strikes');
    assert(probe.notes.slice(-3).map(n=>n.voice).join() === '2,5,2', 'Original and octet');
    $('sound-apply').click();
    assert(new Set(draft().planets.map(p=>p.voice)).size === 8, 'Octet in studio');
    $('undo').click();
    assert($('title').textContent === 'Над крышами' && document.body.classList.contains('listening'), 'Undo octet');
    $('library').click();
    $('originals').click();
    document.querySelector('#list .entry button').click();
    assert($('title').textContent === 'Кассиопея', 'First classic');
    probe.notes.length = 0;
    $('next').click();
    assert($('title').textContent === 'Лунный сад', 'Next preset');
    $('undo').click();
    assert($('title').textContent === 'Кассиопея', 'Undo');
    save('Проверка');
    $('keyboard').click();
    $('layouts').children[2].click();
    $('ready').click();
    assert($('pads').querySelector('kbd').textContent === 'Ф', 'Cyrillic layout');
    $('pads').children[5].click();
    await until(() => probe.notes.length, 'On-screen key');
    const original = draft();
    assert(ids(probe.notes) === '5' &&
      probe.notes[0].midi === OrbitaScore.midi(original,original.planets[5].degree), 'On-screen key pitch');
    checkOutput();
    probe.notes.length = 0;

    $('loop-open').click();
    $('loop-length').value = '4';
    $('loop-length').dispatchEvent(new Event('change'));
    $('bpm').value = '120';
    for (const type of ['input','change']) $('bpm').dispatchEvent(new Event(type));
    key('keydown','KeyT','е');
    assert($('record').getAttribute('aria-pressed') === 'true', 'Start recording');
    chord(['KeyA','ф']);
    $('record').click();
    const take = draft().loop;
    assert(take.length === 4 && ids(take.notes) === '0,2,4' &&
      take.notes.every(n => n.beat === 0), 'Chord on a single beat');
    assert($('record').getAttribute('aria-pressed') === 'false' &&
      $('loop-count').textContent === '3 ноты', 'Stop recording');
    const playing = () => $('play').getAttribute('aria-label') === 'Пауза';
    const manual = () => probe.notes.filter(n => n.beat === 0 && !n.loop && n.id !== 5);
    await until(() => playing() && manual().length >= 3, 'Live chord');
    assert(ids(manual()) === '0,2,4', 'Keyboard repeat ignored');
    $('play').click();
    $('solo').click();
    $('reset').click();
    probe.notes.length = 0;
    $('play').click();
    const lap = beat => probe.notes.filter(n => n.beat === beat);
    await until(() => lap(4).length >= 3 && probe.ctx.currentTime >= lap(4)[2].start, 'Second lap');
    $('play').click();
    assert(probe.notes.every(n => n.loop) && ids(lap(0)) === '0,2,4' &&
      ids(lap(4)) === '0,2,4', 'Solo repeats without orbital notes');
    for (const beat of [0,4]) {
      const starts = lap(beat).map(n => n.start);
      assert(Math.max(...starts) - Math.min(...starts) < .02, 'Chord synchrony');
    }
    assert(Math.abs(lap(4)[0].start - lap(0)[0].start - 2) < .05, 'Loop period');
    save('Созвездие');
    $('next').click();
    assert(!draft().loop?.notes.length, 'Leave recorded score');
    $('library').click();
    const saved = [...document.querySelectorAll('#list .entry')].find(row => row.querySelector('b').textContent === 'Созвездие');
    assert(saved, 'Saved score in collection');
    saved.firstElementChild.click();
    const score = draft();
    assert($('title').textContent === 'Созвездие' && !$('looper').hidden &&
      $('solo').getAttribute('aria-pressed') === 'true' && score.loop.solo &&
      JSON.stringify(score.loop.notes) === JSON.stringify(take.notes), 'Restored solo and notes');

    const events = OrbitaScore.events(score,0,8).map(n => ({...n,time:n.beat*60/score.bpm}));
    assert(events.length === 6 && events.every(n => n.loop), 'Saved loop playback');
    const blob = await new OrbitaAudio().render(events,4,score.space/100);
    const pcm = new Int16Array(await blob.arrayBuffer(),44);
    assert(blob.size === 705644 && pcm.subarray(0,22050).some(v => Math.abs(v)>800) &&
      pcm.subarray(pcm.length/2, pcm.length/2+22050).some(v => Math.abs(v)>800), 'Both WAV laps');
    assert(OrbitaMidi.encode(score,events,8).length>100, 'MIDI');
    const card = await OrbitaCard(score,'Привет','constellation').text();
    assert(card.includes('Привет') && !card.includes('Проверка'), 'Postcard isolation');
    $('radio-open').click();
    $('air-room-5').click();
    probe.notes.length=0;
    $('air-start').click();
    await until(()=>probe.notes.length>1, 'Radio audio');
    const station=()=>JSON.parse(localStorage.getItem('orbita.v1.queue'));
    const first=station().items[0];
    assert(station().source==='wave' && station().items.every(id=>OrbitaComposer.read(id).room===4),'Radio style');
    $('air-like').click();
    assert($('like').getAttribute('aria-pressed')==='true' && station().items[0]===first, 'Radio favourite');
    $('air-similar').click();
    assert(!$('air-focus').hidden && first!==station().items[0], 'Station inspired by a favourite');
    $('air-play').click();
    assert(draft().name==='Созвездие' && station().paused, 'Radio preserves the studio');
    $('dismiss').click();
    const savedStation=JSON.stringify(station());
    $('scenes').click();
    $('film-enter').click();
    const heading=$('heading');
    assert(!$('compact').hidden && !$('film-cover').hidden, 'Cinema');
    $('film-cover').click();
    assert(heading.parentElement===$('compact') && heading.contains($('play')), 'One player in cinema');
    $('exit-focus').click();
    assert(heading.parentElement.tagName==='MAIN' && heading.contains($('play')) &&
      JSON.stringify(station())===savedStation, 'Same controls and position after cinema');
    $('scenes').click();
    await until(()=>document.querySelectorAll('#gallery img.loaded').length===6, 'Offline scene gallery');
    $('scene-calm').click();
    $('scene-galaxy').click();
    assert($('field').dataset.scene==='galaxy' && $('bodies').hidden, 'Galaxy flight');
    await new Promise(resolve=>setTimeout(resolve,130));
    for (const name of ['planet','aurora','horizon','rise','orbits']) {
      $('compact-scenes').click();
      assert($('field').dataset.scene===name, 'Next camera '+name);
      if(name==='planet'){
        const label=$('world-name').textContent;
        $('world-next').click();
        assert($('world-name').textContent!==label, 'Change planet');
      }
      await new Promise(resolve=>setTimeout(resolve,210));
    }
    assert(!$('bodies').hidden && JSON.stringify(station())===savedStation, 'Preserved paused station');
    checkOutput();
    await probe.ctx.close();
    return card;
    """

    private static let letter = """
    assert($('title').textContent === 'Созвездие' && $('message').textContent === 'Привет' &&
      !$('record') && !$('library'), 'Independent postcard');
    assert($('pads').querySelector('kbd').textContent === '1', 'Default postcard layout');
    chord(['Digit1','1']);
    await until(() => probe.notes.length >= 3, 'Postcard keyboard');
    assert(ids(probe.notes) === '0,2,4', 'Postcard chord');
    probe.notes.length = 0;
    $('listen-card').click();
    await until(() => $('play-label').textContent === 'Пауза' && probe.notes.length >= 3 &&
      probe.ctx.currentTime >= probe.notes[2].start, 'Postcard playback');
    assert(probe.notes.every(n => n.loop) && ids(probe.notes.filter(n => n.beat === 0)) === '0,2,4',
      'Postcard honors solo');
    key('keydown','Space',' ');
    assert($('play-label').textContent !== 'Пауза', 'Pause postcard');
    checkOutput();
    await probe.ctx.close();
    return 'WebKit · Night Line, earlier albums, radio, ratings, cinema, six scenes, seek, cover, twenty voices, eight ensembles, octet, keyboard, chord, recording, repeat, solo, save/load, WAV, MIDI and playable postcard passed';
    """

    func check(card: String? = nil) {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        if benchmark {
            config.mediaTypesRequiringUserActionForPlayback = []
            host.setContentSize(NSSize(width:402, height:637))
        }
        config.userContentController.addUserScript(WKUserScript(
            source: Self.setup + (benchmark ? Self.mobileSetup : ""), injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let view = WKWebView(frame: NSRect(origin: .zero, size: host.frame.size), configuration: config)
        web?.navigationDelegate = nil
        web = view
        host.contentView = view
        host.orderBack(nil)
        view.navigationDelegate = self
        postcard = card != nil
        if let card {
            view.loadHTMLString(card, baseURL: nil)
        } else if benchmark {
            let path = CommandLine.arguments.dropFirst(2).first ?? "index.html"
            let file = URL(fileURLWithPath: path).standardizedFileURL
            guard file.pathExtension.lowercased() == "html",
                  var parts = URLComponents(url: file, resolvingAgainstBaseURL: false) else {
                finish("Expected a local HTML build")
            }
            parts.query = "scene=rise&auto=quick&flight=1&audio=player"
            parts.fragment = "night"
            view.customUserAgent = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1"
            view.loadFileURL(parts.url!, allowingReadAccessTo: file)
        } else {
            let file = URL(fileURLWithPath: FileManager.default.currentDirectoryPath).appendingPathComponent("index.html")
            view.loadFileURL(file, allowingReadAccessTo: file)
        }
    }

    func finish(_ message: String, status: Int32 = 1) -> Never {
        web?.navigationDelegate = nil
        web?.stopLoading()
        host.contentView = nil
        web = nil
        host.close()
        print(message)
        exit(status)
    }

    private func fail(_ error: any Error) -> Never {
        let ns = error as NSError
        let detail = ns.userInfo["WKJavaScriptExceptionMessage"] as? String ?? ns.localizedDescription
        finish((postcard ? "Postcard " : "Instrument ") + detail.prefix(600))
    }

    func webView(_ view: WKWebView, didFail navigation: WKNavigation!, withError error: any Error) { fail(error) }
    func webView(_ view: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: any Error) { fail(error) }
    func webViewWebContentProcessDidTerminate(_ view: WKWebView) { finish("WebKit process exited") }

    func webView(_ view: WKWebView, didFinish navigation: WKNavigation!) {
        let script = benchmark ? Self.transition : Self.common + "\n" + (postcard ? Self.letter : Self.instrument)
        view.callAsyncJavaScript(script, arguments: [:], in: nil, in: .page) { result in
            switch result {
            case .success(let value):
                guard let text = value as? String, !text.isEmpty else {
                    self.finish("Missing result")
                }
                if self.benchmark || self.postcard {
                    self.finish(text, status: 0)
                }
                self.check(card: text)
            case .failure(let error):
                self.fail(error)
            }
        }
    }
}

let app = NSApplication.shared
app.setActivationPolicy(.prohibited)
let test = LocalCheck()
test.check()
DispatchQueue.main.asyncAfter(deadline: .now() + 40) {
    test.finish("WebKit time limit exceeded")
}
app.run()
