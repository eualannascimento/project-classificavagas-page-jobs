(function () {
    'use strict';

    const THEMES = ['light', 'dark', 'black'];
    // Igual ao fundo pintado em styles.css. A barra do celular lê esta cor:
    // se ela divergir do --bg, a faixa de cima fica de outra cor que a página.
    const THEME_META = {
        light: '#f2f2f3',
        dark: '#05070b',
        black: '#000000'
    };
    const STYLES = ['restraint', 'editorial'];
    const DENSITIES = ['compact', 'regular', 'comfy'];

    function readStorage(key) {
        try {
            return localStorage.getItem(key);
        } catch (_) {
            return null;
        }
    }

    function applyTheme(theme) {
        if (!THEMES.includes(theme)) theme = 'light';
        document.documentElement.setAttribute('data-theme', theme);
        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.setAttribute('content', THEME_META[theme] || THEME_META.light);
    }

    function applyStyle(style) {
        if (!STYLES.includes(style)) style = 'restraint';
        document.documentElement.setAttribute('data-style', style);
    }

    function applyDensity(density) {
        if (!DENSITIES.includes(density)) density = 'compact';
        document.documentElement.setAttribute('data-density', density);
    }

    const savedTheme = readStorage('cv_theme');
    applyTheme(savedTheme && THEMES.includes(savedTheme) ? savedTheme : 'light');
    applyStyle(readStorage('cv_style') || 'restraint');
    applyDensity(readStorage('cv_density') || 'compact');

    window.cvThemeInit = {
        THEMES,
        THEME_META,
        applyTheme,
        applyStyle,
        applyDensity,
        cycleTheme() {
            const current = document.documentElement.getAttribute('data-theme') || 'light';
            const idx = THEMES.indexOf(current);
            const next = THEMES[(idx + 1) % THEMES.length];
            applyTheme(next);
            try {
                localStorage.setItem('cv_theme', next);
            } catch (_) { /* ignore */ }
            return next;
        }
    };
}());
