import { batchSize, isChapter, isProduction, isRelease } from "./telemetry-schema.js";
import { el } from "./ui.js";
const preference = 'evogenome.telemetry.off';
const features = [
    ['.clock-play, button.clock-next', 'feature.clock'],
    ['.tree-tip, .tree-node', 'feature.tree'],
    ['.protein-zoom', 'feature.protein'],
    ['.chr-grid button, .chr-microscope', 'feature.chromosome'],
    ['.trace-open, .evidence-reveal, .evidence-steps button', 'feature.ancestry'],
];
/** Called only in the packaged public app. All other hosts, including GitHub Pages, stay offline. */
export function startMonitoring(origin = location.origin) {
    const release = document.querySelector('meta[name="evogenome-commit"]')?.content;
    if (!isProduction(origin) || !isRelease(release))
        return;
    const control = el('input', { type: 'checkbox' });
    const settings = el('details', {}, el('summary', {}, 'Privacy and site diagnostics'), 'We send Honeycomb chapter and feature counts, screen size group, load times, slow frames and error categories. ', 'Reports leave out visitor IDs, searches, DNA choices and error messages.', el('label', {}, control, ' Share site diagnostics'));
    document.querySelector('footer')?.append(settings);
    if (navigator.doNotTrack === '1' || ('globalPrivacyControl' in navigator && navigator.globalPrivacyControl === true)) {
        control.disabled = true;
        settings.append('Your browser’s privacy setting has turned reporting off.');
        return;
    }
    try {
        control.checked = localStorage.getItem(preference) !== '1';
    }
    catch { /* default off when blocked */ }
    let chapter = 'home', remaining = 40, timer;
    const events = [];
    const seen = new Set();
    function flush() {
        clearTimeout(timer);
        timer = undefined;
        if (!control.checked || events.length === 0)
            return;
        const device = window.innerWidth < 768 ? 'small' : 'large';
        void fetch('/telemetry', {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, keepalive: true,
            credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
            body: JSON.stringify({ release, device, events: events.splice(0) }),
        }).catch(() => { });
    }
    function record(name, ms = 0) {
        if (!control.checked || remaining === 0 || seen.has(name))
            return;
        seen.add(name); // One of each signal per chapter visit, including repeated render failures.
        remaining--;
        events.push({ name, chapter, ms: Math.min(60_000, Math.max(0, Math.round(ms))) });
        if (events.length >= batchSize || document.hidden)
            flush();
        else
            timer ??= window.setTimeout(flush, 2000);
    }
    function enable(enabled) {
        control.checked = enabled;
        if (!enabled) {
            events.length = 0;
            clearTimeout(timer);
            timer = undefined;
        }
    }
    control.onchange = () => {
        enable(control.checked);
        try {
            if (control.checked)
                localStorage.removeItem(preference);
            else
                localStorage.setItem(preference, '1');
        }
        catch { /* The setting still applies to this tab. */ }
    };
    window.addEventListener('storage', e => { if (e.key === preference)
        enable(e.newValue !== '1'); });
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', () => { if (document.hidden)
        flush(); });
    window.addEventListener('error', e => { record(e.target === window ? 'error.script' : 'error.resource'); }, true);
    window.addEventListener('unhandledrejection', () => { record('error.promise'); });
    document.addEventListener('webglcontextlost', () => { record('error.webgl_lost'); }, true);
    document.addEventListener('webglcontextcreationerror', () => { record('error.webgl_unavailable'); }, true);
    document.addEventListener('click', e => {
        if (!(e.target instanceof Element))
            return;
        for (const [selector, name] of features)
            if (e.target.closest(selector))
                record(name);
    }, true);
    window.addEventListener('load', () => { record('page.load', performance.now()); }, { once: true });
    if (typeof PerformanceObserver !== 'undefined' && 'supportedEntryTypes' in PerformanceObserver) {
        const observer = new PerformanceObserver(list => {
            for (const entry of list.getEntries()) {
                if (entry.name === 'first-contentful-paint')
                    record('page.first_contentful_paint', entry.startTime);
                if (entry.entryType === 'long-animation-frame' && entry.duration >= 100)
                    record('render.slow_frame', entry.duration);
            }
        });
        for (const type of ['paint', 'long-animation-frame']) {
            if (PerformanceObserver.supportedEntryTypes.includes(type))
                observer.observe({ type, buffered: true });
        }
    }
    return {
        open(section) {
            if (!isChapter(section))
                return;
            chapter = section;
            seen.clear();
            record('chapter.open');
        },
        routeError() { record('error.route'); },
    };
}
