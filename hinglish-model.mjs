/*
 * Browser adaptation of the WMLM v1 inference path in WM Keyboard's lm.rs.
 * Copyright (c) 2026 Wasi Master. Licensed under the MIT License.
 * https://github.com/wasi-master/wmkeyboard
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

const WHOLE_WORD = /^[a-z]+(?:'[a-z]+)*$/u;
const MODEL_BYTES = 6590836;
const MODEL_SHA256 = '1cfcda6b800a240f0a34db12dc1eb3f2a1e99c3fc8799f2daef21e75246b85c8';

function matrixVector(matrix, bias, vector) {
  let max = 0;
  for (const x of vector) max = Math.max(max, Math.abs(x));
  const scale = max ? max / 127 : 1;
  const input = Int8Array.from(vector, (x) => Math.sign(x) * Math.round(Math.abs(x / scale)));
  const output = new Float32Array(matrix.rows);
  for (let row = 0; row < output.length; row++) {
    const start = row * input.length;
    let sum = 0;
    for (let i = 0; i < input.length; i++) sum += input[i] * matrix.weights[start + i];
    output[row] = sum * scale * matrix.scales[row] + bias[row];
  }
  return output;
}

function layerNorm(values, weights, bias) {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((sum, x) => sum + (x - mean) ** 2, 0) / values.length;
  const scale = 1 / Math.sqrt(variance + 1e-5);
  return values.map((x, i) => (x - mean) * scale * weights[i] + bias[i]);
}

function attention(q, keys, values, d, heads, position) {
  const output = new Float32Array(d);
  const headSize = d / heads;
  for (let head = 0; head < heads; head++) {
    const start = head * headSize;
    const end = start + headSize;
    const scores = new Float32Array(position + 1);
    let max = -Infinity;
    for (let j = 0; j <= position; j++) {
      let dot = 0;
      for (let i = start; i < end; i++) dot += q[i] * keys[j * d + i];
      scores[j] = dot / Math.sqrt(headSize);
      max = Math.max(max, scores[j]);
    }
    const weights = scores.map((score) => Math.exp(score - max));
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    for (let j = 0; j <= position; j++) {
      const weight = weights[j] / total;
      for (let i = start; i < end; i++) output[i] += weight * values[j * d + i];
    }
  }
  return output;
}

export function createHinglishModel(buffer) {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const decoder = new TextDecoder();
  if (buffer.byteLength !== MODEL_BYTES || decoder.decode(bytes.subarray(0, 4)) !== 'WMLM' ||
      view.getUint32(4, true) !== 1) throw new Error('Invalid WMLM model');
  const headerEnd = 12 + view.getUint32(8, true);
  const metadata = JSON.parse(decoder.decode(bytes.subarray(12, headerEnd)).replace(/\0+$/u, ''));
  const { d, heads, layers, ctx, vocab } = metadata;
  if (d !== 192 || heads !== 4 || layers !== 4 || ctx !== 32 || vocab !== 24576 ||
      view.getUint32(headerEnd, true) !== vocab) throw new Error('Unsupported WMLM model');

  let offset = headerEnd + 4;
  const words = Array.from({ length: vocab }, () => {
    const size = view.getUint16(offset, true);
    offset += 2;
    const word = decoder.decode(bytes.subarray(offset, offset + size));
    offset += size;
    return word;
  });
  const dataStart = Math.ceil(offset / 4) * 4;
  const ids = new Map(words.map((word, id) => [word, id]));
  const tensors = new Map(metadata.tensors.map(({ name, dtype, offset, shape, bytes }) => {
    const start = dataStart + offset;
    if (dtype === 'f32') return [name, new Float32Array(buffer, start, bytes / 4)];
    const [rows, columns] = shape;
    return [name, {
      rows,
      weights: new Int8Array(buffer, start, rows * columns),
      scales: new Float32Array(buffer, start + rows * columns, rows),
    }];
  }));
  const blocks = Array.from({ length: layers }, (_, i) => {
    const t = (name) => tensors.get(`l${i}.${name}`);
    return {
      norm1: [t('ln1.w'), t('ln1.b')], norm2: [t('ln2.w'), t('ln2.b')],
      qkv: [t('qkv.w'), t('qkv.b')], proj: [t('o.w'), t('o.b')],
      up: [t('w1.w'), t('w1.b')], down: [t('w2.w'), t('w2.b')],
      keys: new Float32Array(ctx * d), values: new Float32Array(ctx * d),
    };
  });
  const emb = tensors.get('emb');
  const positions = tensors.get('pos');

  function tokenIds(word) {
    if (/\d/u.test(word)) return [4];
    if (ids.has(word)) return [ids.get(word)];
    const pieces = [];
    for (let i = 0; i < word.length;) {
      let end = Math.min(word.length, i + 5);
      const marker = i === 0 ? '▁' : '##';
      while (end > i && !ids.has(marker + word.slice(i, end))) end--;
      if (end === i) return [3];
      pieces.push(ids.get(marker + word.slice(i, end)));
      i = end;
    }
    return pieces.length ? pieces : [3];
  }

  function stateForToken(token, position) {
    let x = Float32Array.from({ length: d },
      (_, i) => emb.weights[token * d + i] * emb.scales[token] + positions[position * d + i]);
    for (const block of blocks) {
      const qkv = matrixVector(...block.qkv, layerNorm(x, ...block.norm1));
      block.keys.set(qkv.subarray(d, 2 * d), position * d);
      block.values.set(qkv.subarray(2 * d), position * d);
      const projected = matrixVector(...block.proj, attention(qkv, block.keys, block.values, d, heads, position));
      x = x.map((value, i) => value + projected[i]);
      const hidden = matrixVector(...block.up, layerNorm(x, ...block.norm2))
        .map((v) => 0.5 * v * (1 + Math.tanh(0.79788456 * (v + 0.044715 * v ** 3))));
      const back = matrixVector(...block.down, hidden);
      x = x.map((value, i) => value + back[i]);
    }
    return layerNorm(x, tensors.get('ln.w'), tensors.get('ln.b'));
  }

  let previous = [];
  let logits;
  const candidates = words.map((word, i) => WHOLE_WORD.test(word) ? i : -1).filter((id) => id >= 16);
  return {
    suggest(text, limit = 5) {
      const tail = String(text ?? '').slice(-300).toLowerCase().split(/[.!?\n\r]/u).at(-1) ?? '';
      const context = tail.match(/[a-z]+(?:'[a-z]+)*|[0-9]+/gu) ?? [];
      const prefix = /[a-z']$/u.test(tail) ? context.pop() ?? '' : '';
      if (!context.length && !prefix) return [];
      const body = context.slice(-20).flatMap(tokenIds).slice(-(ctx - 5));
      const tokens = [5, 8, 13, 1, ...body];
      let common = 0;
      while (common < tokens.length && tokens[common] === previous[common]) common++;
      if (!logits || common !== tokens.length || common !== previous.length) {
        let state;
        for (let pos = Math.min(common, tokens.length - 1); pos < tokens.length; pos++) {
          state = stateForToken(tokens[pos], pos);
        }
        logits = matrixVector(emb, tensors.get('out_bias'), state);
        previous = tokens;
      }
      const matches = candidates.filter((i) => words[i].startsWith(prefix) && words[i] !== prefix);
      return matches.sort((i, j) => logits[j] - logits[i]).slice(0, limit).map((i) => words[i]);
    },
  };
}

if (typeof WorkerGlobalScope !== 'undefined' && globalThis instanceof WorkerGlobalScope) {
  let model;
  self.onmessage = async ({ data: { id, text } }) => {
    try {
      model ??= (async () => {
        const response = await fetch(new URL('./assets/hi_rom_context.wmlm', import.meta.url));
        if (!response.ok) throw new Error('Model asset unavailable');
        const bytes = await response.arrayBuffer();
        const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
          (value) => value.toString(16).padStart(2, '0')).join('');
        if (digest !== MODEL_SHA256) throw new Error('Model checksum failed');
        return createHinglishModel(bytes);
      })();
      const predictor = await model;
      self.postMessage({ id, words: predictor.suggest(text) });
    } catch {
      self.postMessage({ id, words: [] });
    }
  };
}
