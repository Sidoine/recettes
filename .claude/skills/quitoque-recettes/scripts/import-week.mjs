#!/usr/bin/env node

import { execFileSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { homedir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';

const APPLY = process.argv.includes('--apply');
const REFRESH = process.argv.includes('--refresh');
const INPUT_INDEX = process.argv.indexOf('--input');
const INPUT_PATH = INPUT_INDEX >= 0 ? process.argv[INPUT_INDEX + 1] : null;
const QUITOQUE = 'https://www.quitoque.fr';
const MONTHS = new Map([
  ['janvier', 1], ['fevrier', 2], ['mars', 3], ['avril', 4], ['mai', 5], ['juin', 6],
  ['juillet', 7], ['aout', 8], ['septembre', 9], ['octobre', 10], ['novembre', 11], ['decembre', 12],
]);

function parisDateParts(date = new Date()) {
  const values = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(date).map(({ type, value }) => [type, value]));
  return { year: Number(values.year), month: Number(values.month), day: Number(values.day) };
}

function dateKey({ year, month, day }) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function currentWeek() {
  const today = parisDateParts();
  const monday = new Date(Date.UTC(today.year, today.month - 1, today.day));
  const weekday = monday.getUTCDay() || 7;
  monday.setUTCDate(monday.getUTCDate() - weekday + 1);
  const sunday = new Date(monday);
  sunday.setUTCDate(sunday.getUTCDate() + 6);
  const parts = (date) => ({ year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() });
  return { start: dateKey(parts(monday)), end: dateKey(parts(sunday)) };
}

function parseFrenchDate(text) {
  const match = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').match(/\b(\d{1,2})\s+(janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre)\s+(\d{4})\b/i);
  if (!match) return null;
  const month = MONTHS.get(match[2].toLowerCase());
  return month ? `${match[3]}-${String(month).padStart(2, '0')}-${match[1].padStart(2, '0')}` : null;
}

function slugify(title) {
  return title.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/œ/gi, 'oe').replace(/æ/gi, 'ae').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 255);
}

function sqlString(value) {
  return value == null ? 'NULL' : `'${String(value).replace(/'/g, "''")}'`;
}

function jsonb(value) {
  return `${sqlString(JSON.stringify(value))}::jsonb`;
}

function readExistingQuitoqueRecipes() {
  const query = [
    '\\pset format unaligned',
    '\\pset tuples_only on',
    `SELECT COALESCE(json_agg(json_build_object('title', "title", 'href', "sourceUrl") ORDER BY "title"), '[]'::json)`,
    `FROM "Recipe" WHERE 'Quitoque' = ANY("tags");`,
    '',
  ].join('\n');
  const output = execFileSync('ssh', [
    '-o', 'BatchMode=yes', 'ubuntu@sidoine.net', 'dokku postgres:connect recettes',
  ], { input: query, encoding: 'utf8', windowsHide: true });
  const jsonLine = output.split(/\r?\n/).find((line) => line.trim().startsWith('['));
  if (!jsonLine) throw new Error('La base n’a pas retourné la liste des recettes Quitoque.');
  const recipes = JSON.parse(jsonLine);
  if (recipes.length === 0) throw new Error('Aucune recette taguée Quitoque à réimporter.');
  for (const recipe of recipes) {
    if (!recipe.title || !recipe.href) {
      throw new Error(`La recette « ${recipe.title || 'sans titre'} » n’a pas de source Quitoque; arrêt sans écriture.`);
    }
  }
  return recipes;
}

async function loadPlaywright() {
  try {
    const playwright = await import('playwright');
    return playwright.default ?? playwright;
  } catch {
    const require = createRequire(import.meta.url);
    const globalRoot = execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['root', '-g'], {
      encoding: 'utf8', shell: process.platform === 'win32', windowsHide: true,
    }).trim();
    const playwrightPath = require.resolve('playwright', {
      paths: [path.join(globalRoot, '@playwright', 'cli'), globalRoot],
    });
    const playwright = await import(pathToFileURL(playwrightPath).href);
    return playwright.default ?? playwright;
  }
}

function profileDirectory() {
  if (process.env.QUITOQUE_PROFILE) return process.env.QUITOQUE_PROFILE;
  const root = process.platform === 'win32'
    ? (process.env.LOCALAPPDATA || path.join(homedir(), 'AppData', 'Local'))
    : path.join(homedir(), '.local', 'share');
  return path.join(root, 'Recettes', 'quitoque-profile');
}

async function waitForManualLogin(page) {
  const loggedOut = /\/login(?:\?|$)/.test(page.url())
    || await page.locator('input[type="password"]').count() > 0;
  if (!loggedOut) return;
  if (!process.stdin.isTTY) {
    throw new Error('Quitoque demande une connexion. Relancez le script dans un terminal interactif et connectez-vous dans Chromium.');
  }
  console.log('Connectez-vous à Quitoque dans la fenêtre Chromium. Le profil local conservera la session, jamais le mot de passe.');
  console.log('Une fois arrivé au tableau de bord, revenez ici et appuyez sur Entrée.');
  await once(process.stdin, 'data');
  await page.goto(`${QUITOQUE}/compte/historique-de-commande`, { waitUntil: 'domcontentloaded' });
  if (/\/login(?:\?|$)/.test(page.url())) throw new Error('La connexion Quitoque n’est pas terminée.');
}

async function getWeekOrder(page) {
  const week = currentWeek();
  const cards = await page.locator('.list-order').evaluateAll((elements) => elements.map((element) => ({
    text: element.innerText,
    details: element.querySelector('[data-modal-url-param]')?.getAttribute('data-modal-url-param'),
  })));
  const byDetailsUrl = new Map();
  for (const card of cards) {
    if (!card.details) continue;
    byDetailsUrl.set(card.details, card);
  }
  const matches = [...byDetailsUrl.values()].map((card) => ({ ...card, date: parseFrenchDate(card.text) }))
    .filter((card) => card.date && card.date >= week.start && card.date <= week.end)
    .sort((a, b) => b.date.localeCompare(a.date));
  if (!matches.length) {
    throw new Error(`Aucune box Quitoque trouvée dans l’historique entre le ${week.start} et le ${week.end}. Aucune recette n’a été importée.`);
  }
  const order = matches[0];
  const recipeCount = Number(order.text.match(/\b(\d+)\s+recettes?\b/i)?.[1] || 0);
  if (!recipeCount) throw new Error(`Impossible de lire le nombre de recettes de la box du ${order.date}.`);
  return { ...order, recipeCount, week };
}

async function getRecipeLinks(page, detailsUrl, recipeCount) {
  await page.goto(new URL(detailsUrl, QUITOQUE).href, { waitUntil: 'domcontentloaded' });
  const links = await page.locator('a[href*="/products/"]').evaluateAll((elements) => elements.map((element) => ({
    title: element.innerText.trim(), href: element.href,
  })).filter((item) => item.title));
  const unique = [...new Map(links.map((item) => [item.href, item])).values()];
  const recipes = unique.slice(0, recipeCount);
  if (recipes.length !== recipeCount) {
    throw new Error(`Le récapitulatif annonce ${recipeCount} recettes, mais seules ${recipes.length} fiches ont été trouvées. Aucune écriture n’a été faite.`);
  }
  return recipes;
}

async function scrapeRecipe(page, recipeLink) {
  const url = new URL(recipeLink.href);
  if (url.hostname !== 'www.quitoque.fr' || !url.pathname.startsWith('/products/')) {
    throw new Error(`Lien de recette inattendu, arrêt sans écriture : ${recipeLink.href}`);
  }
  await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  await page.locator('#sylius-product-name').waitFor({ state: 'visible' });
  const expand = page.getByRole('button', { name: /Voir toute la recette/i });
  if (await expand.count() && await expand.first().isVisible()) {
    await expand.first().click();
    await page.waitForFunction(() => /Étape\s+2/i.test(document.querySelector('#steps-default')?.innerText || ''), null, { timeout: 8000 }).catch(() => {});
  }

  return page.evaluate(() => {
    const title = document.querySelector('#sylius-product-name')?.innerText.trim();
    const ingredientLists = [...document.querySelectorAll('#ingredients ul.ingredient-list')];
    const boxList = ingredientLists.find((element) => element.offsetParent !== null) || ingredientLists[0];
    const ingredients = [...(boxList?.querySelectorAll(':scope > li') || [])]
      .map((element) => element.innerText.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const kitchen = [...new Set([...document.querySelectorAll('#ingredients .kitchen-list li')]
      .filter((element) => element.offsetParent !== null)
      .map((element) => element.innerText.replace(/\s+/g, ' ').trim()).filter(Boolean))];
    const stepsElement = document.querySelector('#steps-default');
    const readFormattedText = (node) => {
      if (node.nodeType === Node.TEXT_NODE) return node.textContent || '';
      if (node.nodeType !== Node.ELEMENT_NODE) return '';
      const element = node;
      if (element.matches('button, [role="button"], .toggle-overlay')) return '';
      if (element.tagName === 'BR') return '\n';
      const text = [...element.childNodes].map(readFormattedText).join('');
      if (element.matches('strong, b')) return `**${text}**`;
      if (element.matches('p, div, li, h1, h2, h3, h4')) return `${text}\n`;
      return text;
    };
    const recipeText = stepsElement ? readFormattedText(stepsElement) : '';
    const steps = recipeText.split(/Étape\s+\d+/i)
      .map((part) => {
        const lines = part.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
        if (lines.length === 0) return '';

        // Quitoque présente souvent un intitulé (par ex. « Le riz pilaf »)
        // sur sa propre ligne, puis les instructions. Ne pas inventer un titre
        // si la page ne fournit pas cette séparation.
        const hasHeading = lines.length > 1;
        const heading = hasHeading ? lines.shift().replace(/^\s*\d+[.)]\s*/, '') : '';
        const body = lines.join(' ');
        const sentences = body.split(/(?<=[.!?])\s+(?=[A-ZÀ-ÖØ-Þ])/u).filter(Boolean);
        return [heading, ...sentences].filter(Boolean).join('\n');
      })
      .filter(Boolean);
    const image = [...document.querySelectorAll('img[alt]')].find((element) => element.alt.trim() === title);
    const infoItems = [...document.querySelectorAll('.recipe-infos-short .item-info')];
    const timeMinutes = (label) => {
      const item = infoItems.find((element) => element.innerText.includes(label));
      const value = item?.querySelector('p.bold')?.innerText.match(/\d+\s*min/i)?.[0];
      return value ? Number(value.match(/\d+/)?.[0]) : null;
    };
    const tags = [...document.querySelectorAll('#product-tags .badge')]
      .map((element) => element.innerText.trim()).filter(Boolean);
    const sourceUrl = location.href.split('?')[0];
    return {
      title,
      sourceUrl,
      imageUrl: image?.getAttribute('data-src') || image?.src || null,
      servings: Number(document.querySelector('#ingredients .ingredients p')?.innerText.match(/\d+/)?.[0] || 2),
      prepTimeMinutes: timeMinutes('En cuisine'),
      totalTimeMinutes: timeMinutes('Total'),
      tags,
      ingredients: [...ingredients, ...kitchen.map((ingredient) => `Dans votre cuisine : ${ingredient}`)],
      steps,
    };
  });
}

function insertSql(recipe) {
  const slug = slugify(recipe.title);
  if (!recipe.title || !slug || recipe.ingredients.length === 0 || recipe.steps.length === 0) {
    throw new Error(`Données incomplètes pour « ${recipe.title || 'recette inconnue'} »; aucune écriture n’a été faite.`);
  }
  const values = [
    sqlString(randomUUID()), sqlString(recipe.title), sqlString(slug), 'NULL',
    Number.isInteger(recipe.servings) ? recipe.servings : 'NULL',
    Number.isInteger(recipe.prepTimeMinutes) ? recipe.prepTimeMinutes : 'NULL', 'NULL',
    Number.isInteger(recipe.totalTimeMinutes) ? recipe.totalTimeMinutes : 'NULL',
    sqlString(recipe.imageUrl), sqlString(recipe.sourceUrl), "'TO_DO'",
    `ARRAY[${[...new Set(['Quitoque', ...recipe.tags])].map(sqlString).join(', ')}]::text[]`,
    jsonb(recipe.ingredients), jsonb(recipe.steps), 'NOW()',
  ];
  return `INSERT INTO "Recipe" ("id", "title", "slug", "summary", "servings", "prepTimeMinutes", "cookTimeMinutes", "totalTimeMinutes", "imageUrl", "sourceUrl", "status", "tags", "ingredients", "steps", "updatedAt") VALUES (${values.join(', ')}) ON CONFLICT ("slug") DO UPDATE SET "servings" = COALESCE(EXCLUDED."servings", "Recipe"."servings"), "prepTimeMinutes" = COALESCE(EXCLUDED."prepTimeMinutes", "Recipe"."prepTimeMinutes"), "totalTimeMinutes" = COALESCE(EXCLUDED."totalTimeMinutes", "Recipe"."totalTimeMinutes"), "imageUrl" = COALESCE(EXCLUDED."imageUrl", "Recipe"."imageUrl"), "sourceUrl" = COALESCE(EXCLUDED."sourceUrl", "Recipe"."sourceUrl"), "ingredients" = EXCLUDED."ingredients", "steps" = EXCLUDED."steps", "tags" = ARRAY(SELECT DISTINCT unnest("Recipe"."tags" || EXCLUDED."tags")), "updatedAt" = NOW() RETURNING CASE WHEN xmax = 0 THEN 't' ELSE 'f' END || '|' || "title";`;
}

async function writeToProduction(recipes) {
  const statements = recipes.map(insertSql);
  const sql = ['\\set ON_ERROR_STOP on', '\\pset format unaligned', '\\pset tuples_only on', 'BEGIN;', ...statements, 'COMMIT;', ''].join('\n');
  const child = spawn('ssh', ['-o', 'BatchMode=yes', 'ubuntu@sidoine.net', 'dokku postgres:connect recettes'], {
    stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true,
  });
  let stdout = '';
  let stderr = '';
  child.stdout.setEncoding('utf8').on('data', (chunk) => { stdout += chunk; });
  child.stderr.setEncoding('utf8').on('data', (chunk) => { stderr += chunk; });
  child.stdin.end(sql);
  const [code] = await once(child, 'close');
  if (code !== 0) throw new Error(`Échec de l’import SSH/PostgreSQL (code ${code}). ${stderr.trim()}`);
  const outcomes = stdout.split(/\r?\n/).map((line) => line.trim()).filter((line) => /^[tf]\|/.test(line));
  if (outcomes.length !== recipes.length) {
    throw new Error(`PostgreSQL a confirmé ${outcomes.length} résultat(s) sur ${recipes.length}. Relire la base avant de relancer l’import.`);
  }
  return outcomes.map((line) => ({ inserted: line.startsWith('t|'), title: line.slice(2) }));
}

async function main() {
  if (INPUT_INDEX >= 0 && !INPUT_PATH) throw new Error('Indiquez un fichier JSON après --input.');
  let recipes;
  let label = 'Source JSON locale';
  if (INPUT_INDEX >= 0) {
    recipes = JSON.parse(await readFile(INPUT_PATH, 'utf8'));
    if (!Array.isArray(recipes) || recipes.length === 0) throw new Error('Le fichier d’entrée doit contenir un tableau de recettes.');
  } else if (REFRESH) {
    const { chromium } = await loadPlaywright();
    const context = await chromium.launchPersistentContext(profileDirectory(), {
      headless: false,
      ...(process.platform === 'win32' ? { channel: 'chrome' } : {}),
      timezoneId: 'Europe/Paris',
    });
    try {
      const page = context.pages()[0] || await context.newPage();
      await page.goto(`${QUITOQUE}/compte/historique-de-commande`, { waitUntil: 'domcontentloaded' });
      await waitForManualLogin(page);
      recipes = readExistingQuitoqueRecipes();
      const refreshedRecipes = [];
      for (const link of recipes) refreshedRecipes.push(await scrapeRecipe(page, link));
      recipes = refreshedRecipes;
      label = `Réimport des ${recipes.length} recettes Quitoque déjà enregistrées`;
    } finally {
      await context.close();
    }
  } else {
    const { chromium } = await loadPlaywright();
    const context = await chromium.launchPersistentContext(profileDirectory(), {
      headless: false,
      ...(process.platform === 'win32' ? { channel: 'chrome' } : {}),
      timezoneId: 'Europe/Paris',
    });
    try {
      const page = context.pages()[0] || await context.newPage();
      await page.goto(`${QUITOQUE}/compte/historique-de-commande`, { waitUntil: 'domcontentloaded' });
      await waitForManualLogin(page);
      await page.locator('.list-order').first().waitFor({ state: 'visible' });
      const order = await getWeekOrder(page);
      const links = await getRecipeLinks(page, order.details, order.recipeCount);
      recipes = [];
      for (const link of links) recipes.push(await scrapeRecipe(page, link));
      label = `Box de la semaine ${order.week.start} – ${order.week.end} (livraison ${order.date})`;
    } finally {
      await context.close();
    }
  }

  console.log(`${label} :`);
  for (const recipe of recipes) {
    const tags = recipe.tags.length ? `; tags : ${recipe.tags.join(', ')}` : '';
    console.log(`- ${recipe.title} [${recipe.prepTimeMinutes ?? '?'} min en cuisine, ${recipe.totalTimeMinutes ?? '?'} min au total${tags}]`);
  }
  if (!APPLY) {
    console.log('\nAperçu seulement. Relancez avec --apply pour ajouter ces recettes à la base.');
    return;
  }

  const outcomes = await writeToProduction(recipes);
  const added = outcomes.filter((result) => result.inserted).length;
  const alreadyThere = outcomes.length - added;
  console.log(`\nImport confirmé : ${added} recette(s) ajoutée(s), ${alreadyThere} déjà présente(s) (tag Quitoque assuré).`);
}

main().catch((error) => {
  console.error(error.message || error);
  process.exitCode = 1;
});
