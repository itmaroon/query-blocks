/** Promotional field videos play silently without controls. File videos keep their intrinsic ratio. */
export const toVideoEmbedUrl = (url: string): string | null => {
    let u: URL;
    try { u = new URL(url, window.location.href); } catch { return null; }
    const host = u.hostname.replace(/^www\./, '');
    let id: string | null = null;
    if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0] || null;
    else if (['youtube.com','m.youtube.com','youtube-nocookie.com'].includes(host)) {
        if (u.pathname === '/watch') id = u.searchParams.get('v');
        else id = u.pathname.match(/^\/(?:embed|shorts|live)\/([^/?]+)/)?.[1] ?? null;
    }
    if (id && /^[\w-]{6,20}$/.test(id)) {
        const embed = new URL(`https://www.youtube-nocookie.com/embed/${id}`);
        embed.search = new URLSearchParams({autoplay:'1',mute:'1',loop:'1',playlist:id,controls:'0',playsinline:'1',rel:'0'}).toString();
        return embed.href;
    }
    if (host === 'vimeo.com' || host === 'player.vimeo.com') {
        const match = u.pathname.match(/(\d{5,})/);
        if (match) {
            const embed = new URL(`https://player.vimeo.com/video/${match[1]}`);
            embed.search = new URLSearchParams({autoplay:'1',muted:'1',loop:'1',controls:'0',playsinline:'1',autopause:'0'}).toString();
            // Preserve Vimeo's unlisted-video access hash when supplied.
            const hash = u.searchParams.get('h') || u.pathname.match(/^\/\d+\/([a-f0-9]+)$/)?.[1];
            if (hash) embed.searchParams.set('h', hash);
            return embed.href;
        }
    }
    return null;
};

const play = (video: HTMLVideoElement) => { void video.play()?.catch(() => {}); };
let visibility: IntersectionObserver | undefined;
const watch = (video: HTMLVideoElement) => {
    if (!('IntersectionObserver' in window)) { play(video); return; }
    visibility ??= new IntersectionObserver(entries => {
        for (const entry of entries) {
            const target = entry.target as HTMLVideoElement;
            if (!target.isConnected) { visibility?.unobserve(target); continue; }
            if (entry.isIntersecting) play(target); else target.pause();
        }
    }, {threshold:0});
    visibility.observe(video);
};

export const renderVideoField = (el: Element, url: string) => {
    const figure = el.matches('figure') ? el : el.querySelector('figure') || el;
    for (const old of figure.querySelectorAll('video,iframe')) {
        if (old instanceof HTMLVideoElement) { visibility?.unobserve(old); old.pause(); }
        old.remove();
    }
    const embed = toVideoEmbedUrl(url);
    let player: HTMLVideoElement | HTMLIFrameElement;
    if (embed) {
        const iframe = document.createElement('iframe');
        iframe.src = embed;
        iframe.loading = 'lazy';
        iframe.allowFullscreen = true;
        iframe.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
        iframe.referrerPolicy = 'strict-origin-when-cross-origin';
        iframe.title = 'video';
        player = iframe;
    } else {
        const video = document.createElement('video');
        video.muted = true;
        video.defaultMuted = true;
        video.autoplay = true;
        video.loop = true;
        video.controls = false;
        video.playsInline = true;
        video.preload = 'metadata';
        video.src = url;
        player = video;
    }
    player.classList.add('itmar_video_player');
    const aspect = (figure as HTMLElement).style.aspectRatio;
    if (aspect) {
        player.style.aspectRatio = aspect;
        player.style.objectFit = 'cover';
    }
    figure.appendChild(player);
    if (player instanceof HTMLVideoElement) watch(player);
};
