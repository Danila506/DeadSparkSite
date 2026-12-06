import { setupAtlas } from './atlas.mjs';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const hero = document.querySelector('.hero');
const motionToggle = document.querySelector('#motion-toggle');
const soundToggle = document.querySelector('#sound-toggle');
const ambience = document.querySelector('#hero-ambience');
const clips = document.querySelectorAll('.expedition video[data-src]');
const visibleRatio = new Map();
const manuallyPlayed = new Set();
let motionEnabled = !reducedMotion.matches;
let soundEnabled = false;
let heroVisible = false;

function updateSound() {
    soundToggle.setAttribute('aria-pressed', String(soundEnabled));
    if (!soundEnabled || !heroVisible || document.hidden) {
        ambience.pause();
        return;
    }
    if (!ambience.hasAttribute('src')) ambience.src = ambience.dataset.src;
    ambience.play().catch((error) => {
        if (error.name === 'AbortError') return;
        soundEnabled = false;
        soundToggle.setAttribute('aria-pressed', 'false');
        soundToggle.textContent = 'Звук недоступен';
        soundToggle.disabled = true;
    });
}

function updateClip(clip) {
    const manual = manuallyPlayed.has(clip);
    const allowed = manual || (motionEnabled && !navigator.connection?.saveData);
    if (!allowed) clip.classList.remove('is-playing');
    if (!allowed || document.hidden || (visibleRatio.get(clip) ?? 0) < (manual ? 0.1 : 0.55)) {
        clip.pause();
        return;
    }
    if (clip.ended) return;
    if (!clip.hasAttribute('src')) clip.src = clip.dataset.src;
    clip.play().catch(() => {});
}

function updateMotion() {
    hero.classList.toggle('motion-on', motionEnabled && !document.hidden);
    motionToggle.setAttribute('aria-pressed', String(motionEnabled));
    clips.forEach(updateClip);
}

const observer = new IntersectionObserver((entries) => {
    for (const { target, intersectionRatio } of entries) {
        if (target === hero) {
            heroVisible = intersectionRatio >= 0.1;
            hero.classList.toggle('in-view', heroVisible);
            updateSound();
        } else {
            visibleRatio.set(target, intersectionRatio);
            updateClip(target);
        }
    }
}, { threshold: [0, 0.1, 0.55] });

observer.observe(hero);
clips.forEach((clip) => {
    const replay = clip.parentElement.querySelector('.clip-play');
    replay.hidden = false;
    replay.addEventListener('click', () => {
        manuallyPlayed.add(clip);
        clip.currentTime = 0;
        updateClip(clip);
    });
    clip.addEventListener('playing', () => clip.classList.add('is-playing'));
    observer.observe(clip);
});

motionToggle.hidden = false;
motionToggle.addEventListener('click', () => {
    motionEnabled = !motionEnabled;
    if (!motionEnabled) manuallyPlayed.clear();
    updateMotion();
});
reducedMotion.addEventListener('change', () => {
    motionEnabled = !reducedMotion.matches;
    if (!motionEnabled) manuallyPlayed.clear();
    updateMotion();
});
soundToggle.hidden = false;
soundToggle.addEventListener('click', () => {
    soundEnabled = !soundEnabled;
    updateSound();
});
document.addEventListener('visibilitychange', () => {
    updateMotion();
    updateSound();
});
updateMotion();
setupAtlas(() => motionEnabled);
