import { test, expect } from '@playwright/test';

// O service worker passaria a buscar o JSON por fora da rota de teste.
test.use({ serviceWorkers: 'block' });

/**
 * Travas da auditoria: rota do link compartilhado, nome do campo de busca,
 * contraste do texto pequeno e cor da barra do navegador.
 */

function contraste(frente, fundo) {
    const canal = (c) => {
        const valor = c / 255;
        return valor <= 0.04045 ? valor / 12.92 : ((valor + 0.055) / 1.055) ** 2.4;
    };
    const luminancia = ([r, g, b]) => 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b);
    const clara = Math.max(luminancia(frente), luminancia(fundo));
    const escura = Math.min(luminancia(frente), luminancia(fundo));
    return (clara + 0.05) / (escura + 0.05);
}

async function contrasteDo(page, seletor) {
    return page.locator(seletor).first().evaluate((el) => {
        // O Chrome recente devolve color() e oklch(), não só rgb().
        const ler = (cor) => {
            const tela = document.createElement('canvas');
            tela.width = 1;
            tela.height = 1;
            const ctx = tela.getContext('2d', { willReadFrequently: true });
            ctx.clearRect(0, 0, 1, 1);
            ctx.fillStyle = cor;
            ctx.fillRect(0, 0, 1, 1);
            const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
            return { rgb: [r, g, b], alpha: a / 255 };
        };
        const frente = ler(getComputedStyle(el).color);
        let nodo = el;
        let fundo = null;
        while (nodo) {
            const lido = ler(getComputedStyle(nodo).backgroundColor);
            if (lido.alpha > 0.95) {
                fundo = lido.rgb;
                break;
            }
            nodo = nodo.parentElement;
        }
        return { frente: frente.rgb, fundo: fundo || [255, 255, 255] };
    }).then(({ frente, fundo }) => contraste(frente, fundo));
}

const VAGA = {
    title: 'Analista de dados',
    company: 'Acme',
    location: 'São Paulo',
    url: 'https://example.com/vaga',
    company_type: 'Tecnologia',
    category: '01 - Dados',
    level: '01 - Pleno',
    contract: 'CLT',
    published_date: '2026-12-01',
    inserted_date: '2026-12-01',
    location_country: 'BRASIL',
    location_state: 'SP',
    location_city: 'São Paulo',
    location_scope: 'BRASIL',
    'affirmative?': '02 - Não',
    'remote?': '02 - Não'
};

async function servirVaga(page) {
    const corpo = JSON.stringify([VAGA]);
    await page.route(/\/assets\/data\/json\//, async (route) => {
        const url = route.request().url();
        if (url.includes('catalog_manifest')) {
            await route.continue();
            return;
        }
        if (url.endsWith('.gz')) {
            await route.abort();
            return;
        }
        await route.fulfill({ contentType: 'application/json', body: corpo });
    });
}

test('a home nomeia a busca e não trata os atalhos como abas', async ({ page }) => {
    await page.goto('/');

    await expect(page.locator('#productHub')).toBeVisible();
    await expect(page.locator('.top-product-tabs')).not.toHaveAttribute('role', 'tablist');
    await expect(page.locator('#tabVagas')).not.toHaveAttribute('role', 'tab');
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#f2f2f3');
});

test('texto pequeno e botão principal passam de 4,5:1', async ({ page }) => {
    await page.goto('/');

    expect(await contrasteDo(page, '.product-card:not(.product-card-featured) .product-kicker')).toBeGreaterThanOrEqual(4.5);
    expect(await contrasteDo(page, '.hub-brand small')).toBeGreaterThanOrEqual(4.5);
    expect(await contrasteDo(page, '.product-card p')).toBeGreaterThanOrEqual(4.5);
    expect(await contrasteDo(page, '.hub-button-primary')).toBeGreaterThanOrEqual(4.5);
});

test('link de filtro sem hash abre as vagas e o link copiado guarda #vagas', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await servirVaga(page);
    await page.goto('/?f_company=Acme');

    await expect(page.locator('html')).toHaveAttribute('data-route', 'vagas');
    await expect(page.locator('#productHub')).toBeHidden();
    await expect(page.locator('.job-card').first()).toBeVisible({ timeout: 20000 });
    await expect(page.locator('#searchInput')).toHaveAccessibleName('Buscar vagas, empresas ou cargos');
    expect(await contrasteDo(page, '.job-count')).toBeGreaterThanOrEqual(4.5);
    expect(await contrasteDo(page, '.job-location')).toBeGreaterThanOrEqual(4.5);

    await expect(page.locator('#copySearchLink')).toBeVisible();
    await page.locator('#copySearchLink').click();
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('#vagas');
    const copiado = await page.evaluate(() => navigator.clipboard.readText());
    expect(copiado).toContain('f_company=Acme');
    expect(copiado).not.toMatch(/#vagas.*\?/);
});

test('ordenação desconhecida na URL não substitui a ordem padrão', async ({ page }) => {
    await servirVaga(page);
    await page.goto('/?sort=not-a-sort#vagas');
    await expect(page.locator('.sort-label')).toHaveText('Publicadas ↓');
});

test('tema escuro guardado não escurece a barra na home, e acompanha as vagas', async ({ page }) => {
    await page.addInitScript(() => {
        localStorage.setItem('cv_theme', 'dark');
        localStorage.setItem('cv_has_visited', '1');
    });
    await servirVaga(page);
    await page.goto('/');

    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#f2f2f3');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    await page.goto('/#vagas');
    await expect(page.locator('.job-card').first()).toBeVisible({ timeout: 20000 });
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#05070b');
    const diferencaDaBarra = await page.evaluate(() => {
        const hex = document.querySelector('meta[name="theme-color"]').content.slice(1);
        const meta = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
        const tela = document.createElement('canvas');
        tela.width = 1;
        tela.height = 1;
        const ctx = tela.getContext('2d', { willReadFrequently: true });
        ctx.fillStyle = getComputedStyle(document.body).backgroundColor;
        ctx.fillRect(0, 0, 1, 1);
        const fundo = [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
        return Math.max(...meta.map((canal, i) => Math.abs(canal - fundo[i])));
    });
    expect(diferencaDaBarra).toBeLessThanOrEqual(2);
    expect(await contrasteDo(page, '.job-location')).toBeGreaterThanOrEqual(4.5);

    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'black'));
    expect(await contrasteDo(page, '.job-location')).toBeGreaterThanOrEqual(4.5);
});

test('página inexistente avisa e não pede indexação', async ({ page }) => {
    const resposta = await page.goto('/404.html');
    expect(resposta.ok()).toBeTruthy();
    await expect(page.locator('h1')).toHaveText('Página não encontrada');
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');
    await expect(page.getByRole('link', { name: 'Voltar ao início' })).toBeVisible();
});

test('a lista não mostra data vazia, não cobre o cartão com aviso e cabe os filtros', async ({ page }) => {
    await servirVaga(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/#vagas');
    await expect(page.locator('.job-card').first()).toBeVisible({ timeout: 20000 });
    await expect(page.locator('.brand-meta-update')).toBeHidden();
    await page.waitForTimeout(600);
    await expect(page.locator('.theme-toast.visible')).toHaveCount(0);

    const cortados = await page.evaluate(() => {
        const largura = document.documentElement.clientWidth;
        return [...document.querySelectorAll('.filter-chips-scroll .filter-chip')]
            .filter((chip) => {
                const caixa = chip.getBoundingClientRect();
                return caixa.width > 0 && (caixa.left < -1 || caixa.right > largura + 1);
            })
            .map((chip) => chip.innerText.trim());
    });
    expect(cortados).toEqual([]);
    expect(await contrasteDo(page, '.top-product-tab.active')).toBeGreaterThanOrEqual(4.5);
});
