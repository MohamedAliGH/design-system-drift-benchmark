#!/usr/bin/env node
/**
 * measure.mjs — offline token matcher (Shape B)
 * Node builtins only. Deterministic.
 * Usage: node scripts/measure.mjs <tokens.json> <dump.json> [out.json]
 */

import fs from 'fs';

// ============================================================================
// CIEDE2000 Implementation
// Sharma, Wu & Dalal (2005) reference formula, kL = kC = kH = 1
// ============================================================================

const COLOUR_THRESHOLD = 1.0;
const PX_THRESHOLD = 0.5;

/**
 * Convert hex to RGB
 */
function hexToRgb(hex) {
    const clean = hex.replace(/^#/, '');
    const bigint = parseInt(clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean, 16);
    return { r: (bigint >> 16) & 255, g: (bigint >> 8) & 255, b: bigint & 255 };
}

/**
 * Convert rgb(string) to RGB object
 */
function rgbStringToRgb(str) {
    const match = str.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
    if (!match) return null;
    return { r: +match[1], g: +match[2], b: +match[3] };
}

/**
 * Parse a CSS color value to RGB object
 */
function parseColor(value) {
    if (value.startsWith('#')) return hexToRgb(value);
    const rgb = rgbStringToRgb(value);
    return rgb || null;
}

/**
 * Convert RGB to XYZ using sRGB D65
 */
function rgbToXyz(rgb) {
    const r = rgb.r / 255;
    const g = rgb.g / 255;
    const b = rgb.b / 255;

    const linR = r <= 0.04045 ? r / 12.92 : Math.pow((r + 0.055) / 1.055, 2.4);
    const linG = g <= 0.04045 ? g / 12.92 : Math.pow((g + 0.055) / 1.055, 2.4);
    const linB = b <= 0.04045 ? b / 12.92 : Math.pow((b + 0.055) / 1.055, 2.4);

    const x = linR * 0.4124564 + linG * 0.3575761 + linB * 0.1804375;
    const y = linR * 0.2126729 + linG * 0.7151522 + linB * 0.0721750;
    const z = linR * 0.0193339 + linG * 0.1191920 + linB * 0.9503041;

    return { x, y, z };
}

/**
 * Convert XYZ to CIELAB D65
 */
function xyzToLab(xyz) {
    const Yn = 1.0;
    const Xn = 0.95047;
    const Zn = 1.08883;

    const f = (t) => t > 0.008856 ? Math.pow(t, 1/3) : 7.787 * t + 16 / 116;

    const L = 116 * f(xyz.y / Yn) - 16;
    const a = 500 * (f(xyz.x / Xn) - f(xyz.y / Yn));
    const b = 200 * (f(xyz.y / Yn) - f(xyz.z / Zn));

    return { L, a, b };
}

/**
 * CIEDE2000 colour difference between two CIELAB colours (kL = kC = kH = 1)
 */
function deltaE00(lab1, lab2) {
    const rad = d => d * Math.PI / 180;
    const deg = r => r * 180 / Math.PI;
    const hue = (b, a) => {
        if (a === 0 && b === 0) return 0;
        const h = deg(Math.atan2(b, a));
        return h < 0 ? h + 360 : h;
    };

    const C1 = Math.hypot(lab1.a, lab1.b);
    const C2 = Math.hypot(lab2.a, lab2.b);
    const Cbar = (C1 + C2) / 2;
    const G = 0.5 * (1 - Math.sqrt(Math.pow(Cbar, 7) / (Math.pow(Cbar, 7) + Math.pow(25, 7))));

    const a1p = (1 + G) * lab1.a;
    const a2p = (1 + G) * lab2.a;
    const C1p = Math.hypot(a1p, lab1.b);
    const C2p = Math.hypot(a2p, lab2.b);
    const h1p = hue(lab1.b, a1p);
    const h2p = hue(lab2.b, a2p);

    const dLp = lab2.L - lab1.L;
    const dCp = C2p - C1p;
    let dhp = 0;
    if (C1p * C2p !== 0) {
        dhp = h2p - h1p;
        if (dhp > 180) dhp -= 360;
        else if (dhp < -180) dhp += 360;
    }
    const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin(rad(dhp / 2));

    const Lbarp = (lab1.L + lab2.L) / 2;
    const CbarP = (C1p + C2p) / 2;
    let hbarp = h1p + h2p;
    if (C1p * C2p !== 0) {
        if (Math.abs(h1p - h2p) > 180) hbarp += h1p + h2p < 360 ? 360 : -360;
        hbarp /= 2;
    }

    const T = 1
        - 0.17 * Math.cos(rad(hbarp - 30))
        + 0.24 * Math.cos(rad(2 * hbarp))
        + 0.32 * Math.cos(rad(3 * hbarp + 6))
        - 0.20 * Math.cos(rad(4 * hbarp - 63));
    const dTheta = 30 * Math.exp(-Math.pow((hbarp - 275) / 25, 2));
    const RC = 2 * Math.sqrt(Math.pow(CbarP, 7) / (Math.pow(CbarP, 7) + Math.pow(25, 7)));
    const SL = 1 + 0.015 * Math.pow(Lbarp - 50, 2) / Math.sqrt(20 + Math.pow(Lbarp - 50, 2));
    const SC = 1 + 0.045 * CbarP;
    const SH = 1 + 0.015 * CbarP * T;
    const RT = -Math.sin(rad(2 * dTheta)) * RC;

    const tL = dLp / SL;
    const tC = dCp / SC;
    const tH = dHp / SH;
    return Math.sqrt(tL * tL + tC * tC + tH * tH + RT * tC * tH);
}

// ============================================================================
// Matching Logic
// ============================================================================

/**
 * Normalize font-family list for comparison (case-insensitive, ignore quotes/spaces)
 */
function normalizeFontFamily(family) {
    if (!family) return '';
    const names = family.split(/,\s*/)
        .map(n => n.trim())
        .map(n => n.replace(/["'\(\)]/g, ''))
        .map(n => n.toLowerCase())
        .map(n => n === 'blinkmacsystemfont' ? 'system-ui' : n);
    return [...new Set(names)].sort().join(',');
}

/**
 * Parse px/categorized value for comparison
 */
function parsePxCat(value) {
    if (!value) return 0;
    const match = value.match(/([\d.]+)/);
    return match ? parseFloat(match[1]) : 0;
}

/**
 * Match a dump value against token definitions
 */
function matchTokens(tokens, dump) {
    const results = {
        dump: dump.url,
        categories: {}
    };

    // Group tokens by type/category
    const tokenByCategory = {};
    for (const [name, def] of Object.entries(tokens.tokens)) {
        const cat = def.type;
        if (!tokenByCategory[cat]) {
            tokenByCategory[cat] = [];
        }
        tokenByCategory[cat].push({ name, ...def });
    }

    // Match each dump value against tokens
    for (const v of dump.values) {
        const cat = v.category;
        if (!cat || !tokenByCategory[cat]) continue;

        let matchedToken = null;
        let deltaE = 0;
        let isMatched = false;
        let tokenName = null;
        let nearest = Infinity;

        for (const token of tokenByCategory[cat]) {
            if (cat === 'font-family') {
                const normV = normalizeFontFamily(v.value);
                const normT = normalizeFontFamily(token.value);

                if (normV === normT) {
                    isMatched = true;
                    deltaE = 0;
                    matchedToken = token;
                    tokenName = token.name;
                    break;
                }
            } else if (cat === 'color') {
                const tokenRgb = parseColor(token.value);
                const dumpRgb = parseColor(v.value);

                if (tokenRgb && dumpRgb) {
                    const lab1 = xyzToLab(rgbToXyz(tokenRgb));
                    const lab2 = xyzToLab(rgbToXyz(dumpRgb));
                    const distance = deltaE00(lab1, lab2);
                    nearest = Math.min(nearest, distance);

                    if (distance <= COLOUR_THRESHOLD) {
                        isMatched = true;
                        deltaE = distance;
                        matchedToken = token;
                        tokenName = token.name;
                        break;
                    }
                }
            } else {
                // For spacing/radius/border-width: absolute px difference
                const diff = Math.abs(parsePxCat(v.value) - parsePxCat(token.value));
                nearest = Math.min(nearest, diff);

                if (diff <= PX_THRESHOLD) {
                    isMatched = true;
                    deltaE = diff;
                    matchedToken = token;
                    tokenName = token.name;
                    break;
                }
            }
        }

        if (!isMatched && Number.isFinite(nearest)) {
            deltaE = nearest;
        }

        // Add to appropriate category bucket
        if (!results.categories[cat]) {
            results.categories[cat] = { matched: [], drifted: [] };
        }

        if (isMatched) {
            const matchItem = {
                selector: v.selector,
                property: v.property,
                value: v.value,
                token: tokenName || '',
                deltaE: Math.round(deltaE * 1000) / 1000
            };
            results.categories[cat].matched.push(matchItem);
        } else {
            results.categories[cat].drifted.push({
                selector: v.selector,
                property: v.property,
                value: v.value,
                category: cat,
                deltaE: Math.round(deltaE * 1000) / 1000
            });
        }
    }

    return results;
}

/**
 * Main entry point
 */
function main() {
    if (process.argv.length < 4) {
        console.error('Usage: node scripts/measure.mjs <tokens.json> <dump.json> [out.json]');
        process.exit(1);
    }

    const tokensPath = process.argv[2];
    const dumpPath = process.argv[3];
    const outputPath = process.argv[4] || 'results.json';

    try {
        const tokens = JSON.parse(fs.readFileSync(tokensPath, 'utf8'));
        const dump = JSON.parse(fs.readFileSync(dumpPath, 'utf8'));

        const results = matchTokens(tokens, dump);

        fs.writeFileSync(outputPath, JSON.stringify(results, null, 2));
    } catch (err) {
        console.error('Error:', err.message);
        process.exit(1);
    }
}

main();
