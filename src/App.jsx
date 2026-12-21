import React, { useState, useEffect, useMemo, useRef } from 'react';
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  collection,
  getDocs,
  writeBatch,
} from 'firebase/firestore';
import {
  ChevronLeft,
  ChevronRight,
  SkipBack,
  SkipForward,
  Upload,
  Sparkles,
  BookOpen,
  TrendingUp,
  Settings,
  Loader2,
  Download,
  RefreshCw,
  Trash2,
  X,
  LogIn,
  LogOut,
  ShieldCheck,
  Cpu,
  Cloud,
  ArrowUpRight,
  AlertTriangle,
  ListFilter,
  Smartphone,
  Play,
  Award,
} from 'lucide-react';

// ============================================================================
// CUSTOM BRAND LOGO (Matches Your Knight + Two Sparkles SVG)
// ============================================================================
function ChessHelperLogo({ className = 'w-8 h-8' }) {
  return (
    <svg viewBox="0 0 280 280" className={className} aria-label="ChessHelper Logo">
      <rect width="280" height="280" rx="64" fill="#241F1B" stroke="#3B322B" strokeWidth="6" />
      <g transform="translate(22, 16) scale(0.92)">
        <path
          fill="#F3EFEA"
          d="M116 28 C148 28 182 54 196 102 C206 138 206 184 198 214 L84 214 C90 184 114 162 126 144 L96 126 L72 138 C52 146 38 134 32 114 L26 94 L68 76 C76 48 94 28 116 28 Z"
        />
        <circle cx="96" cy="74" r="10" fill="#241F1B" />
        <rect
          x="44"
          y="102"
          width="24"
          height="7"
          rx="3.5"
          transform="rotate(-18 44 102)"
          fill="#241F1B"
        />
        <path
          fill="#F3EFEA"
          d="M68 228 L208 228 C215 228 220 233 220 240 L220 252 L56 252 L56 240 C56 233 61 228 68 228 Z"
        />
        <path
          fill="#5EA375"
          d="M214 34 C214 29 222 29 222 34 L222 48 L236 48 C241 48 241 56 236 56 L222 56 L222 70 C222 75 214 75 214 70 L214 56 L200 56 C195 56 195 48 200 48 L214 48 Z"
        />
        <path
          fill="#D98A3C"
          d="M244 88 C244 85 249 85 249 88 L249 96 L257 96 C260 96 260 101 257 101 L249 101 L249 109 C249 112 244 112 244 109 L244 101 L236 101 C233 101 233 96 236 96 L244 96 Z"
        />
      </g>
    </svg>
  );
}

// ============================================================================
// FIREBASE CONFIGURATION (Your chesshelper-d07f1 project)
// ============================================================================
const firebaseConfig = {
  apiKey: 'AIzaSyDsFbqoVopqcdePAfsGwWp80FFce3OaYpc',
  authDomain: 'chesshelper-d07f1.firebaseapp.com',
  projectId: 'chesshelper-d07f1',
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const googleProvider = new GoogleAuthProvider();

const DEFAULT_WORKER_URL = 'https://chesshelper-coach.patteri6907.workers.dev';

// ============================================================================
// CHESS ENGINE, FEN PARSER/GENERATOR & OPENING DETECTOR
// ============================================================================
const INITIAL_BOARD = [
  ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'],
  ['p', 'p', 'p', 'p', 'p', 'p', 'p', 'p'],
  ['', '', '', '', '', '', '', ''],
  ['', '', '', '', '', '', '', ''],
  ['', '', '', '', '', '', '', ''],
  ['', '', '', '', '', '', '', ''],
  ['P', 'P', 'P', 'P', 'P', 'P', 'P', 'P'],
  ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'],
];

const PIECE_VALUES = { p: 1, n: 3, b: 3.2, r: 5, q: 9, k: 0 };

const PIECE_UNICODE = {
  K: '♔', Q: '♕', R: '♖', B: '♗', N: '♘', P: '♙',
  k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟',
};

function cloneBoard(b) {
  return b.map((row) => [...row]);
}

function sqToCoords(sq) {
  if (!sq || sq.length < 2) return null;
  const col = sq.charCodeAt(0) - 97;
  const row = 8 - parseInt(sq[1], 10);
  if (col < 0 || col > 7 || row < 0 || row > 7) return null;
  return { r: row, c: col };
}

function coordsToSq(r, c) {
  return String.fromCharCode(97 + c) + (8 - r);
}

function isWhitePiece(p) {
  return p && p === p.toUpperCase();
}

function isEnemyPiece(p, isWhite) {
  if (!p) return false;
  return isWhite ? p === p.toLowerCase() : p === p.toUpperCase();
}

function isOwnPiece(p, isWhite) {
  if (!p) return false;
  return isWhite ? p === p.toUpperCase() : p === p.toLowerCase();
}

function boardToFen(board, isWhiteTurn, castlingRights = 'KQkq', moveNum = 1) {
  const rows = board.map((row) => {
    let empty = 0;
    let str = '';
    for (const cell of row) {
      if (!cell) {
        empty++;
      } else {
        if (empty > 0) {
          str += empty;
          empty = 0;
        }
        str += cell;
      }
    }
    if (empty > 0) str += empty;
    return str;
  });
  return (
    rows.join('/') +
    ' ' +
    (isWhiteTurn ? 'w' : 'b') +
    ' ' +
    (castlingRights || '-') +
    ' - 0 ' +
    moveNum
  );
}

function fenToBoard(fen) {
  if (!fen) return cloneBoard(INITIAL_BOARD);
  const placement = fen.split(' ')[0];
  const rows = placement.split('/');
  if (rows.length !== 8) return cloneBoard(INITIAL_BOARD);
  return rows.map((rowStr) => {
    const row = [];
    for (const ch of rowStr) {
      if (/\d/.test(ch)) {
        const count = parseInt(ch, 10);
        for (let i = 0; i < count; i++) row.push('');
      } else {
        row.push(ch);
      }
    }
    while (row.length < 8) row.push('');
    return row.slice(0, 8);
  });
}

function detectOpeningName(headers, tokens) {
  if (headers.ECOUrl) {
    const slug = headers.ECOUrl.split('/').pop() || '';
    if (slug) {
      return slug.replace(/-\d.*$/, '').replace(/-/g, ' ');
    }
  }
  if (headers.Opening) return headers.Opening;

  const seq = tokens.slice(0, 6).join(' ');
  if (seq.startsWith('e4 c6')) return 'Caro-Kann Defense';
  if (seq.startsWith('e4 c5')) return 'Sicilian Defense';
  if (seq.startsWith('e4 e6')) return 'French Defense';
  if (seq.startsWith('e4 d5')) return 'Scandinavian Defense';
  if (seq.startsWith('e4 e5 Nf3 Nc6 Bc4')) return 'Italian Game';
  if (seq.startsWith('e4 e5 Nf3 Nc6 Bb5')) return 'Ruy Lopez';
  if (seq.startsWith('e4 e5')) return 'Open Game (1.e4 e5)';
  if (seq.startsWith('d4 d5 Bf4') || seq.startsWith('d4 Nf6 Bf4')) return 'London System';
  if (seq.startsWith('d4 d5 c4')) return "Queen's Gambit";
  if (seq.startsWith('d4 Nf6 c4 g6')) return "King's Indian Defense";
  if (seq.startsWith('d4')) return 'Queen Pawn Opening';
  if (seq.startsWith('c4')) return 'English Opening';
  return headers.ECO ? 'ECO ' + headers.ECO : 'Unclassified Opening';
}

function canPieceReach(board, fromR, fromC, toR, toC, piece, isCapture) {
  const type = piece.toLowerCase();
  const isWhite = isWhitePiece(piece);
  const dr = toR - fromR;
  const dc = toC - fromC;
  const absR = Math.abs(dr);
  const absC = Math.abs(dc);

  if (fromR === toR && fromC === toC) return false;
  if (isOwnPiece(board[toR][toC], isWhite)) return false;

  if (type === 'p') {
    const dir = isWhite ? -1 : 1;
    const startRow = isWhite ? 6 : 1;
    if (dc === 0 && !isCapture && !board[toR][toC]) {
      if (dr === dir) return true;
      if (fromR === startRow && dr === 2 * dir && !board[fromR + dir][fromC]) return true;
    }
    if (absC === 1 && dr === dir && (isCapture || board[toR][toC])) return true;
    return false;
  }
  if (type === 'n') return (absR === 2 && absC === 1) || (absR === 1 && absC === 2);
  if (type === 'k') return absR <= 1 && absC <= 1;

  const isStraight = dr === 0 || dc === 0;
  const isDiag = absR === absC;
  if (type === 'r' && !isStraight) return false;
  if (type === 'b' && !isDiag) return false;
  if (type === 'q' && !isStraight && !isDiag) return false;

  const stepR = dr === 0 ? 0 : dr > 0 ? 1 : -1;
  const stepC = dc === 0 ? 0 : dc > 0 ? 1 : -1;
  let r = fromR + stepR;
  let c = fromC + stepC;
  while (r !== toR || c !== toC) {
    if (board[r][c] !== '') return false;
    r += stepR;
    c += stepC;
  }
  return true;
}

function applySanMove(board, san, isWhiteTurn) {
  const next = cloneBoard(board);
  const clean = san.replace(/[+#!?]+$/g, '').trim();
  if (!clean) return { board: next, from: null, to: null };

  if (clean === 'O-O' || clean === '0-0') {
    const r = isWhiteTurn ? 7 : 0;
    next[r][6] = next[r][4];
    next[r][5] = next[r][7];
    next[r][4] = '';
    next[r][7] = '';
    return { board: next, from: coordsToSq(r, 4), to: coordsToSq(r, 6) };
  }
  if (clean === 'O-O-O' || clean === '0-0-0') {
    const r = isWhiteTurn ? 7 : 0;
    next[r][2] = next[r][4];
    next[r][3] = next[r][0];
    next[r][4] = '';
    next[r][0] = '';
    return { board: next, from: coordsToSq(r, 4), to: coordsToSq(r, 2) };
  }

  let promo = null;
  let movePart = clean;
  if (movePart.includes('=')) {
    const parts = movePart.split('=');
    movePart = parts[0];
    promo = isWhiteTurn ? parts[1][0].toUpperCase() : parts[1][0].toLowerCase();
  }

  const destSq = movePart.slice(-2);
  const dest = sqToCoords(destSq);
  if (!dest) return { board: next, from: null, to: null };

  const isCapture = movePart.includes('x');
  const prefix = movePart.slice(0, -2).replace('x', '');

  let pieceChar = 'p';
  let disambig = prefix;
  if (prefix.length > 0 && 'KQRBN'.includes(prefix[0])) {
    pieceChar = prefix[0].toLowerCase();
    disambig = prefix.slice(1);
  }
  const targetPiece = isWhiteTurn ? pieceChar.toUpperCase() : pieceChar;

  let chosenFrom = null;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (next[r][c] === targetPiece) {
        if (disambig.length === 1) {
          if (/[a-h]/.test(disambig) && c !== disambig.charCodeAt(0) - 97) continue;
          if (/[1-8]/.test(disambig) && r !== 8 - parseInt(disambig, 10)) continue;
        } else if (disambig.length === 2) {
          if (coordsToSq(r, c) !== disambig) continue;
        }
        if (canPieceReach(next, r, c, dest.r, dest.c, targetPiece, isCapture)) {
          chosenFrom = { r, c };
          break;
        }
      }
    }
    if (chosenFrom) break;
  }

  if (chosenFrom) {
    if (pieceChar === 'p' && isCapture && !next[dest.r][dest.c]) {
      next[chosenFrom.r][dest.c] = '';
    }
    next[dest.r][dest.c] = promo || targetPiece;
    next[chosenFrom.r][chosenFrom.c] = '';
    return {
      board: next,
      from: coordsToSq(chosenFrom.r, chosenFrom.c),
      to: destSq,
    };
  }

  return { board: next, from: null, to: destSq };
}

function evaluateBoardHeuristic(board) {
  let score = 0;
  const centerSquares = [
    [3, 3], [3, 4], [4, 3], [4, 4],
  ];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p) continue;
      const val = PIECE_VALUES[p.toLowerCase()] || 0;
      const isW = isWhitePiece(p);
      score += isW ? val : -val;
      if (centerSquares.some(([cr, cc]) => cr === r && cc === c)) {
        score += isW ? 0.25 : -0.25;
      }
    }
  }
  return Math.round(score * 10) / 10;
}

function findSuggestedBestMoveHeuristic(board, isWhiteTurn) {
  let bestMove = null;
  let bestEval = isWhiteTurn ? -999 : 999;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p || isWhitePiece(p) !== isWhiteTurn) continue;

      for (let tr = 0; tr < 8; tr++) {
        for (let tc = 0; tc < 8; tc++) {
          const target = board[tr][tc];
          const isCap = isEnemyPiece(target, isWhiteTurn);
          if (canPieceReach(board, r, c, tr, tc, p, isCap)) {
            const sim = cloneBoard(board);
            sim[tr][tc] = p;
            sim[r][c] = '';
            const ev = evaluateBoardHeuristic(sim);
            if ((isWhiteTurn && ev > bestEval) || (!isWhiteTurn && ev < bestEval)) {
              bestEval = ev;
              const prefix = p.toLowerCase() === 'p' ? '' : p.toUpperCase();
              bestMove = {
                from: coordsToSq(r, c),
                to: coordsToSq(tr, tc),
                san: prefix + (isCap ? 'x' : '') + coordsToSq(tr, tc),
                evalAfter: ev,
              };
            }
          }
        }
      }
    }
  }
  return bestMove;
}

function uciToReadableMove(board, uci) {
  if (!uci || uci.length < 4) return null;
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  const coords = sqToCoords(from);
  const dest = sqToCoords(to);
  if (!coords || !dest) return { from, to, san: `${from}->${to}` };
  const piece = board[coords.r]?.[coords.c] || '';
  const target = board[dest.r]?.[dest.c] || '';
  const pChar = piece.toLowerCase() === 'p' ? '' : piece.toUpperCase();
  const cap = target ? 'x' : '';
  return {
    from,
    to,
    san: `${pChar}${cap}${to} (${from}→${to})`,
  };
}

function makeSafeDocId(rawKey) {
  return btoa(unescape(encodeURIComponent(rawKey)))
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 64);
}

// Compact serializer so saved game analyses take only ~4-6 KB per game
function serializeGameAnalysis(game) {
  if (!game || !game.analyzed) return null;
  return {
    engineUsed: game.engineUsed || 'Stockfish 10 WASM',
    blunders: game.blunders || 0,
    mistakes: game.mistakes || 0,
    inaccuracies: game.inaccuracies || 0,
    greatMoves: game.greatMoves || 0,
    userAccuracy: game.userAccuracy ?? null,
    gameReviewReport: game.gameReviewReport || null,
    frameEvals: game.frames.map((f) => ({
      e: f.eval ?? 0,
      m: f.mate ?? null,
      t: f.tag ?? null,
      b: f.bestMove ? { f: f.bestMove.from, t: f.bestMove.to, s: f.bestMove.san } : null,
    })),
  };
}

function hydrateGameWithAnalysis(gameObj, savedAnalysis) {
  if (!savedAnalysis || !Array.isArray(savedAnalysis.frameEvals)) return gameObj;
  const hydratedFrames = gameObj.frames.map((frame, idx) => {
    const ev = savedAnalysis.frameEvals[idx];
    if (!ev) return frame;
    return {
      ...frame,
      eval: typeof ev.e === 'number' ? ev.e : frame.eval,
      mate: ev.m ?? null,
      tag: ev.t ?? null,
      bestMove: ev.b ? { from: ev.b.f, to: ev.b.t, san: ev.b.s } : null,
    };
  });

  return {
    ...gameObj,
    frames: hydratedFrames,
    analyzed: true,
    engineUsed: savedAnalysis.engineUsed || 'Stockfish 10 WASM',
    blunders: savedAnalysis.blunders || 0,
    mistakes: savedAnalysis.mistakes || 0,
    inaccuracies: savedAnalysis.inaccuracies || 0,
    greatMoves: savedAnalysis.greatMoves || 0,
    userAccuracy: savedAnalysis.userAccuracy ?? null,
    gameReviewReport: savedAnalysis.gameReviewReport || null,
  };
}

function parseSinglePgn(rawPgn, index = 0, extraMeta = {}) {
  const headers = {};
  const headerRegex = /\[(\w+)\s+"([^"]*)"\]/g;
  let match;
  while ((match = headerRegex.exec(rawPgn)) !== null) {
    headers[match[1]] = match[2];
  }

  let body = rawPgn
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\d+\.(\.\.)?/g, ' ')
    .replace(/\s+(1-0|0-1|1\/2-1\/2|\*)\s*$/, '')
    .trim();

  const tokens = body.split(/\s+/).filter((t) => t && !['1-0', '0-1', '1/2-1/2', '*'].includes(t));
  const openingName = detectOpeningName(headers, tokens);

  let board = cloneBoard(INITIAL_BOARD);
  let castling = 'KQkq';
  const frames = [
    {
      ply: 0,
      san: 'Start',
      turn: 'w',
      board: cloneBoard(board),
      fen: boardToFen(board, true, castling, 1),
      from: null,
      to: null,
      eval: 0.2,
      mate: null,
      tag: null,
      bestMove: null,
    },
  ];

  tokens.forEach((san, idx) => {
    const isWhite = idx % 2 === 0;
    const res = applySanMove(board, san, isWhite);
    board = res.board;
    if (san.startsWith('K') || san.startsWith('O-O')) {
      castling = isWhite ? castling.replace(/[KQ]/g, '') : castling.replace(/[kq]/g, '');
    }
    frames.push({
      ply: idx + 1,
      san,
      turn: isWhite ? 'w' : 'b',
      board: cloneBoard(board),
      fen: boardToFen(board, !isWhite, castling, Math.floor((idx + 1) / 2) + 1),
      from: res.from,
      to: res.to,
      eval: evaluateBoardHeuristic(board),
      mate: null,
      tag: null,
      bestMove: null,
    });
  });

  const uniqueUrl =
    extraMeta.url ||
    headers.Link ||
    `${headers.Site || 'Chess'}-${headers.Date || ''}-${headers.White || ''}-${headers.Black || ''}-${tokens.slice(0, 8).join('')}`;

  const docId = makeSafeDocId(uniqueUrl || `game-${index}-${Date.now()}`);

  const baseGame = {
    id: docId,
    uniqueKey: uniqueUrl,
    gameUrl: extraMeta.url || headers.Link || uniqueUrl,
    endTime: extraMeta.end_time || 0,
    timeClass: extraMeta.time_class || headers.TimeControl || '',
    opening: openingName,
    white: headers.White || 'White Player',
    black: headers.Black || 'Black Player',
    whiteElo: headers.WhiteElo || '',
    blackElo: headers.BlackElo || '',
    result: headers.Result || '*',
    date: headers.Date || new Date().toISOString().slice(0, 10).replace(/-/g, '.'),
    event: headers.Event || 'Live Chess',
    pgn: rawPgn.trim(),
    frames,
    analyzed: false,
    engineUsed: null,
    blunders: 0,
    mistakes: 0,
    inaccuracies: 0,
    greatMoves: 0,
    userAccuracy: null,
    gameReviewReport: null,
  };

  return extraMeta.savedAnalysis
    ? hydrateGameWithAnalysis(baseGame, extraMeta.savedAnalysis)
    : baseGame;
}

function parseBulkPgns(text) {
  const chunks = text
    .split(/(?=\[Event\s+")/g)
    .map((c) => c.trim())
    .filter(Boolean);
  if (chunks.length === 0 && text.trim()) {
    return [parseSinglePgn(text.trim(), 0)];
  }
  return chunks.map((chunk, i) => parseSinglePgn(chunk, i));
}

// ============================================================================
// BROWSER STOCKFISH ENGINE RUNNER (Web Worker via CDN Blob)
// ============================================================================
async function createStockfishWorker() {
  try {
    const sfUrl = 'https://cdnjs.cloudflare.com/ajax/libs/stockfish.js/10.0.2/stockfish.js';
    const blob = new Blob([`importScripts('${sfUrl}');`], { type: 'application/javascript' });
    const worker = new Worker(URL.createObjectURL(blob));
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Stockfish init timeout')), 5000);
      worker.onmessage = (e) => {
        if (String(e.data).includes('uciok')) {
          clearTimeout(timer);
          resolve();
        }
      };
      worker.onerror = (err) => {
        clearTimeout(timer);
        reject(err);
      };
      worker.postMessage('uci');
    });
    return worker;
  } catch (err) {
    console.warn('Stockfish WebAssembly unavailable, falling back to heuristic:', err);
    return null;
  }
}

function evaluatePositionWithStockfish(worker, fen, isWhiteToMove, depth = 9) {
  return new Promise((resolve) => {
    let bestMoveUci = null;
    let scoreCp = 0;
    let mateIn = null;

    const timeout = setTimeout(() => {
      worker.removeEventListener('message', onMsg);
      resolve({ bestMoveUci, evalWhite: scoreCp / 100, mate: mateIn });
    }, 2000);

    const onMsg = (e) => {
      const line = String(e.data);
      if (line.startsWith('info ') && line.includes(' score ')) {
        const cpMatch = line.match(/score cp (-?\d+)/);
        const mateMatch = line.match(/score mate (-?\d+)/);
        if (cpMatch) {
          const rawCp = parseInt(cpMatch[1], 10);
          scoreCp = isWhiteToMove ? rawCp : -rawCp;
          mateIn = null;
        } else if (mateMatch) {
          const rawMate = parseInt(mateMatch[1], 10);
          mateIn = isWhiteToMove ? rawMate : -rawMate;
          scoreCp = mateIn > 0 ? 9900 : -9900;
        }
      }
      if (line.startsWith('bestmove ')) {
        clearTimeout(timeout);
        worker.removeEventListener('message', onMsg);
        const parts = line.split(' ');
        bestMoveUci = parts[1] && parts[1] !== '(none)' ? parts[1] : null;
        resolve({
          bestMoveUci,
          evalWhite: Math.round((scoreCp / 100) * 10) / 10,
          mate: mateIn,
        });
      }
    };

    worker.addEventListener('message', onMsg);
    worker.postMessage(`position fen ${fen}`);
    worker.postMessage(`go depth ${depth}`);
  });
}

function getGamePhase(ply, totalPlies) {
  const moveNum = Math.ceil(ply / 2);
  if (moveNum <= 10) return 'Opening';
  if (ply >= totalPlies - 14 && totalPlies > 30) return 'Endgame';
  return 'Middlegame';
}

// Calibrated Chess.com-style Elo estimate using accuracy/ACPL + optional opponent rating anchor
function estimateEloFromAccuracy(accuracyPct, anchorRating = null) {
  const acc = Math.max(10, Math.min(99, Number(accuracyPct) || 50));
  // Baseline empirical curve mapping accuracy (40-95%) to rating (~500-2400)
  const rawEst = 400 + Math.pow(acc / 100, 2.2) * 2050;
  let blended = rawEst;
  if (anchorRating && Number.isFinite(anchorRating) && anchorRating > 100) {
    // Anchor gently toward opponent/actual rating so short games stay realistic
    blended = rawEst * 0.55 + anchorRating * 0.45;
  }
  return Math.max(100, Math.min(2800, Math.round(blended / 10) * 10));
}

function estimateEloFromAcpl(avgCpLoss, anchorRating = null) {
  const cp = Math.max(5, Math.min(250, Number(avgCpLoss) || 65));
  // Inverse mapping: lower centipawn loss => higher estimated Elo
  const rawEst = 2400 * Math.exp(-0.0085 * cp) + 250;
  let blended = rawEst;
  if (anchorRating && Number.isFinite(anchorRating) && anchorRating > 100) {
    blended = rawEst * 0.6 + anchorRating * 0.4;
  }
  return Math.max(100, Math.min(2800, Math.round(blended / 10) * 10));
}

// ============================================================================
// MAIN APPLICATION COMPONENT
// ============================================================================
export default function App() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState('');

  const [games, setGames] = useState(() => {
    try {
      const cached = localStorage.getItem('ch_games_library');
      if (!cached) return [];
      const parsed = JSON.parse(cached);
      if (!Array.isArray(parsed)) return [];
      return parsed.map((item, idx) =>
        parseSinglePgn(item.pgn, idx, {
          url: item.uniqueKey || item.id,
          end_time: item.endTime || 0,
          time_class: item.timeClass || '',
          savedAnalysis: item.savedAnalysis || null,
        })
      );
    } catch {
      return [];
    }
  });

  const [selectedGameId, setSelectedGameId] = useState('');
  const [currentPly, setCurrentPly] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [activeTab, setActiveTab] = useState('review');
  const [gameFilter, setGameFilter] = useState('');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const [savedChessComUser, setSavedChessComUser] = useState(
    () => localStorage.getItem('ch_chesscom_user') || ''
  );
  const [usernameInput, setUsernameInput] = useState(
    () => localStorage.getItem('ch_chesscom_user') || ''
  );
  const [syncingGames, setSyncingGames] = useState(false);
  const [syncProgress, setSyncProgress] = useState('');
  const [cloudStatus, setCloudStatus] = useState('Local Cache');
  const [loadingCloudLibrary, setLoadingCloudLibrary] = useState(false);

  const [workerEndpoint, setWorkerEndpoint] = useState(
    () => localStorage.getItem('ch_worker_url') || DEFAULT_WORKER_URL
  );
  const [directGeminiKey, setDirectGeminiKey] = useState(
    () => localStorage.getItem('ch_gemini_key') || ''
  );

  const [analyzingProgress, setAnalyzingProgress] = useState(null);
  const [generatingNarrative, setGeneratingNarrative] = useState(false);
  const [activeHighlightIdx, setActiveHighlightIdx] = useState(-1);
  const [loadingMoveExplain, setLoadingMoveExplain] = useState(false);
  const [moveExplanation, setMoveExplanation] = useState('');
  const [inspectedCard, setInspectedCard] = useState(null);

  const [auditSampleSize, setAuditSampleSize] = useState(15);
  const [loadingLongTerm, setLoadingLongTerm] = useState(false);
  const [batchScanStatus, setBatchScanStatus] = useState('');
  const [insightError, setInsightError] = useState('');
  const [telemetryDossier, setTelemetryDossier] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('ch_latest_audit') || 'null');
      return saved?.telemetryDossier || null;
    } catch {
      return null;
    }
  });
  const [styleProfile, setStyleProfile] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('ch_latest_audit') || 'null');
      return saved?.styleProfile || null;
    } catch {
      return null;
    }
  });
  const [insightCards, setInsightCards] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('ch_latest_audit') || 'null');
      return Array.isArray(saved?.insightCards) ? saved.insightCards : [];
    } catch {
      return [];
    }
  });

  const [showImportModal, setShowImportModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [bulkPgnInput, setBulkPgnInput] = useState('');
  const [toast, setToast] = useState('');
  const toastTimerRef = useRef(null);
  const deferredInstallPromptRef = useRef(null);

  const notify = (msg) => {
    setToast(msg);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(''), 4000);
  };

  useEffect(() => {
    const onBeforeInstall = (e) => {
      e.preventDefault();
      deferredInstallPromptRef.current = e;
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  const handleInstallAndroidApp = async () => {
    if (deferredInstallPromptRef.current) {
      deferredInstallPromptRef.current.prompt();
      await deferredInstallPromptRef.current.userChoice;
      deferredInstallPromptRef.current = null;
    } else {
      notify('In Chrome, tap the 3-dot menu → "Add to Home screen" to install.');
    }
  };

  useEffect(() => {
    localStorage.setItem('ch_worker_url', workerEndpoint);
  }, [workerEndpoint]);

  useEffect(() => {
    localStorage.setItem('ch_gemini_key', directGeminiKey);
  }, [directGeminiKey]);

  useEffect(() => {
    try {
      const compact = games.slice(0, 120).map((g) => ({
        id: g.id,
        uniqueKey: g.uniqueKey,
        endTime: g.endTime,
        timeClass: g.timeClass,
        pgn: g.pgn,
        savedAnalysis: serializeGameAnalysis(g),
      }));
      localStorage.setItem('ch_games_library', JSON.stringify(compact));
    } catch (err) {
      console.warn('Could not persist games to localStorage:', err);
    }
  }, [games]);

  const saveGamesToFirestore = async (currentUser, gamesList) => {
    if (!currentUser || !gamesList?.length) return;
    try {
      const batch = writeBatch(db);
      gamesList.slice(0, 400).forEach((g) => {
        const ref = doc(db, 'users', currentUser.uid, 'games', g.id);
        batch.set(
          ref,
          {
            uniqueKey: g.uniqueKey,
            endTime: g.endTime || 0,
            timeClass: g.timeClass || '',
            pgn: g.pgn,
            savedAnalysis: serializeGameAnalysis(g),
            updatedAt: Date.now(),
          },
          { merge: true }
        );
      });
      await batch.commit();
      setCloudStatus('Firestore Synced');
    } catch (err) {
      console.warn('Firestore batch save warning:', err);
    }
  };

  const saveSingleGameAnalysisToFirestore = async (currentUser, gameObj) => {
    if (!currentUser || !gameObj) return;
    try {
      const ref = doc(db, 'users', currentUser.uid, 'games', gameObj.id);
      await setDoc(
        ref,
        {
          uniqueKey: gameObj.uniqueKey,
          endTime: gameObj.endTime || 0,
          timeClass: gameObj.timeClass || '',
          pgn: gameObj.pgn,
          savedAnalysis: serializeGameAnalysis(gameObj),
          updatedAt: Date.now(),
        },
        { merge: true }
      );
      setCloudStatus('Firestore Synced');
    } catch (err) {
      console.warn('Could not save game analysis to Firestore:', err);
    }
  };

  const saveMultiGameAuditToStorage = async (currentUser, auditPayload) => {
    try {
      localStorage.setItem('ch_latest_audit', JSON.stringify(auditPayload));
    } catch (err) {
      console.warn('Could not save audit to localStorage:', err);
    }
    if (!currentUser) return;
    try {
      await setDoc(
        doc(db, 'users', currentUser.uid, 'audits', 'latest'),
        { ...auditPayload, updatedAt: Date.now() },
        { merge: true }
      );
    } catch (err) {
      console.warn('Could not save audit to Firestore:', err);
    }
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      setAuthLoading(false);

      if (currentUser) {
        setLoadingCloudLibrary(true);
        try {
          const userDocRef = doc(db, 'users', currentUser.uid);
          const userSnap = await getDoc(userDocRef);
          let resolvedUsername = savedChessComUser;
          if (userSnap.exists() && userSnap.data().chessComUsername) {
            resolvedUsername = userSnap.data().chessComUsername;
            setSavedChessComUser(resolvedUsername);
            setUsernameInput(resolvedUsername);
            localStorage.setItem('ch_chesscom_user', resolvedUsername);
          }

          // Load persisted multi-game audit if present in Firestore
          try {
            const auditRef = doc(db, 'users', currentUser.uid, 'audits', 'latest');
            const auditSnap = await getDoc(auditRef);
            if (auditSnap.exists()) {
              const aData = auditSnap.data();
              if (aData.telemetryDossier) setTelemetryDossier(aData.telemetryDossier);
              if (aData.styleProfile) setStyleProfile(aData.styleProfile);
              if (Array.isArray(aData.insightCards)) setInsightCards(aData.insightCards);
              localStorage.setItem(
                'ch_latest_audit',
                JSON.stringify({
                  telemetryDossier: aData.telemetryDossier || null,
                  styleProfile: aData.styleProfile || null,
                  insightCards: aData.insightCards || [],
                })
              );
            }
          } catch (auditErr) {
            console.warn('Could not restore cloud audit:', auditErr);
          }

          const gamesColRef = collection(db, 'users', currentUser.uid, 'games');
          const gamesSnap = await getDocs(gamesColRef);
          const cloudGames = [];
          gamesSnap.forEach((docSnap) => {
            const d = docSnap.data();
            if (d.pgn) {
              cloudGames.push(
                parseSinglePgn(d.pgn, cloudGames.length, {
                  url: d.uniqueKey || docSnap.id,
                  end_time: d.endTime || 0,
                  time_class: d.timeClass || '',
                  savedAnalysis: d.savedAnalysis || null,
                })
              );
            }
          });

          let mergedGames = [...games];
          if (cloudGames.length > 0) {
            const byKey = new Map();
            mergedGames.forEach((g) => byKey.set(g.uniqueKey, g));
            cloudGames.forEach((cg) => {
              const existing = byKey.get(cg.uniqueKey);
              if (!existing) {
                byKey.set(cg.uniqueKey, cg);
              } else if (!existing.analyzed && cg.analyzed) {
                byKey.set(cg.uniqueKey, cg);
              }
            });
            mergedGames = Array.from(byKey.values()).sort(
              (a, b) => (b.endTime || 0) - (a.endTime || 0)
            );
            setGames(mergedGames);
            setCloudStatus('Firestore Synced');
          }

          if (resolvedUsername) {
            await syncAllChessComGames(resolvedUsername, true, currentUser, mergedGames);
          }
        } catch (err) {
          console.warn('Firestore load error:', err);
          setCloudStatus('Local Cache');
        } finally {
          setLoadingCloudLibrary(false);
        }
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!selectedGameId && games.length > 0) {
      setSelectedGameId(games[0].id);
    }
  }, [games, selectedGameId]);

  const filteredGames = useMemo(() => {
    if (!gameFilter.trim()) return games;
    const q = gameFilter.toLowerCase();
    return games.filter(
      (g) =>
        g.white.toLowerCase().includes(q) ||
        g.black.toLowerCase().includes(q) ||
        g.opening.toLowerCase().includes(q) ||
        g.date.includes(q) ||
        g.result.includes(q)
    );
  }, [games, gameFilter]);

  const activeGame = useMemo(
    () => games.find((g) => g.id === selectedGameId) || games[0] || null,
    [games, selectedGameId]
  );

  useEffect(() => {
    if (activeGame && savedChessComUser) {
      const isBlack =
        activeGame.black.toLowerCase() === savedChessComUser.toLowerCase();
      setFlipped(isBlack);
    }
    setActiveHighlightIdx(-1);
  }, [activeGame?.id, savedChessComUser]);

  const currentFrame = useMemo(() => {
    if (!activeGame) return null;
    const safePly = Math.min(Math.max(0, currentPly), activeGame.frames.length - 1);
    return activeGame.frames[safePly];
  }, [activeGame, currentPly]);

  const displayedBoard = useMemo(() => {
    if (inspectedCard?.fen) {
      return fenToBoard(inspectedCard.fen);
    }
    return currentFrame?.board || INITIAL_BOARD;
  }, [inspectedCard, currentFrame]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (showImportModal || showSettingsModal || !activeGame) return;
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if (e.key === 'ArrowRight') {
        setInspectedCard(null);
        setCurrentPly((p) => Math.min(activeGame.frames.length - 1, p + 1));
      } else if (e.key === 'ArrowLeft') {
        setInspectedCard(null);
        setCurrentPly((p) => Math.max(0, p - 1));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeGame, showImportModal, showSettingsModal]);

  const handleGoogleSignIn = async () => {
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err.message || 'Google sign-in failed.');
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  // ==========================================================================
  // CHESS.COM COMPLETE ARCHIVE SYNC
  // ==========================================================================
  const syncAllChessComGames = async (
    rawUsername,
    silent = false,
    overrideUser = null,
    existingGamesList = null
  ) => {
    const cleanUser = (rawUsername || '').trim().toLowerCase();
    if (!cleanUser) {
      if (!silent) notify('Enter your Chess.com username first.');
      return;
    }

    const currentUser = overrideUser || user;
    const currentList = existingGamesList || games;

    setSyncingGames(true);
    setSyncProgress('Fetching archives…');

    try {
      const archivesRes = await fetch(
        `https://api.chess.com/pub/player/${cleanUser}/games/archives`
      );
      if (!archivesRes.ok) {
        throw new Error(`Chess.com user "${cleanUser}" not found.`);
      }
      const { archives } = await archivesRes.json();
      if (!archives || archives.length === 0) {
        throw new Error('No games found on this Chess.com account.');
      }

      const existingKeys = new Set(currentList.map((g) => g.uniqueKey));
      const newlyFetched = [];

      const reversedArchives = [...archives].reverse();
      for (let i = 0; i < reversedArchives.length; i++) {
        const archiveUrl = reversedArchives[i];
        const parts = archiveUrl.split('/');
        const ym = `${parts[parts.length - 2]}-${parts[parts.length - 1]}`;
        setSyncProgress(`Checking ${ym} (${i + 1}/${reversedArchives.length})…`);

        const monthRes = await fetch(archiveUrl);
        if (!monthRes.ok) continue;
        const { games: monthGames } = await monthRes.json();
        if (!monthGames) continue;

        let sawExistingInMonth = false;
        for (const item of [...monthGames].reverse()) {
          if (!item.pgn) continue;
          const key = item.url || `${item.end_time}-${item.white?.username}`;
          if (existingKeys.has(key)) {
            sawExistingInMonth = true;
            continue;
          }
          existingKeys.add(key);
          newlyFetched.push(
            parseSinglePgn(item.pgn, newlyFetched.length, {
              url: key,
              end_time: item.end_time || 0,
              time_class: item.time_class || '',
            })
          );
        }

        if (silent && sawExistingInMonth && i >= 1) {
          break;
        }
      }

      setSavedChessComUser(cleanUser);
      localStorage.setItem('ch_chesscom_user', cleanUser);

      if (currentUser) {
        await setDoc(
          doc(db, 'users', currentUser.uid),
          { chessComUsername: cleanUser, updatedAt: Date.now() },
          { merge: true }
        );
      }

      if (newlyFetched.length > 0) {
        const combined = [...newlyFetched, ...currentList].sort(
          (a, b) => (b.endTime || 0) - (a.endTime || 0)
        );
        setGames(combined);
        if (!selectedGameId && combined[0]) {
          setSelectedGameId(combined[0].id);
        }
        if (currentUser) {
          setSyncProgress(`Saving ${newlyFetched.length} games to cloud…`);
          await saveGamesToFirestore(currentUser, newlyFetched);
        }
        notify(`Synced ${newlyFetched.length} new games (${combined.length} total).`);
      } else if (!silent) {
        notify(`Library up to date (${currentList.length} games).`);
      }

      setShowImportModal(false);
    } catch (err) {
      if (!silent) notify(err.message || 'Could not sync Chess.com games.');
    } finally {
      setSyncingGames(false);
      setSyncProgress('');
    }
  };

  // ==========================================================================
  // GEMINI AI CALLER (Routes through authenticated Cloudflare Worker)
  // ==========================================================================
  const callCoachAI = async (promptText, expectJson = false) => {
    const cleanWorker = workerEndpoint.trim();
    if (cleanWorker) {
      const idToken = await auth.currentUser.getIdToken();
      const res = await fetch(cleanWorker, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ prompt: promptText, expectJson }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Worker error (${res.status})`);
      return data.reply;
    }

    const cleanKey = directGeminiKey.trim();
    if (cleanKey) {
      const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${cleanKey}`;
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: promptText }] }],
          generationConfig: expectJson ? { responseMimeType: 'application/json' } : undefined,
          systemInstruction: {
            parts: [
              {
                text: 'You are a direct, analytical chess coach. Zero cheerleading, zero horoscope flattery, zero patronizing metaphors. Explain tactical and positional ideas clearly in plain language grounded in Stockfish numbers.',
              },
            ],
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || 'Gemini API error');
      return data?.candidates?.[0]?.content?.parts?.[0]?.text || 'No response from Gemini.';
    }

    throw new Error('No Cloudflare Worker URL or Gemini API key configured.');
  };

  // ==========================================================================
  // FULL CHESS.COM-STYLE GAME REVIEW: STOCKFISH CURVE + AI NARRATIVE WALKTHROUGH
  // ==========================================================================
  const analyzeActiveGameWithStockfish = async () => {
    if (!activeGame) return;
    const total = activeGame.frames.length;
    setAnalyzingProgress({ current: 0, total, engine: 'Starting Stockfish…' });
    setInspectedCard(null);
    setActiveHighlightIdx(-1);

    const sfWorker = await createStockfishWorker();
    const engineLabel = sfWorker ? 'Stockfish 10 WASM' : 'Material Heuristic';
    const updatedFrames = activeGame.frames.map((f) => ({ ...f }));

    const playerLower = (savedChessComUser || '').toLowerCase();
    const userIsBlack = playerLower && activeGame.black.toLowerCase() === playerLower;
    const userColor = userIsBlack ? 'b' : 'w';

    try {
      for (let i = 0; i < total; i++) {
        setAnalyzingProgress({ current: i + 1, total, engine: engineLabel });
        const frame = updatedFrames[i];
        const isWhiteToMove = i % 2 === 0;

        if (sfWorker) {
          const res = await evaluatePositionWithStockfish(sfWorker, frame.fen, isWhiteToMove, 9);
          frame.eval = res.evalWhite;
          frame.mate = res.mate;
          frame.bestMove = res.bestMoveUci
            ? uciToReadableMove(frame.board, res.bestMoveUci)
            : null;
        } else {
          frame.eval = evaluateBoardHeuristic(frame.board);
          frame.bestMove = findSuggestedBestMoveHeuristic(frame.board, isWhiteToMove);
        }
      }
    } finally {
      if (sfWorker) sfWorker.terminate();
    }

    let blunders = 0;
    let mistakes = 0;
    let inaccuracies = 0;
    let greatMoves = 0;
    let userAccuracySum = 0;
    let userMoveCount = 0;
    const keyMoments = [];

    for (let i = 1; i < updatedFrames.length; i++) {
      const prev = updatedFrames[i - 1];
      const curr = updatedFrames[i];
      const isWhiteMove = curr.turn === 'w';
      const playerBefore = isWhiteMove ? prev.eval : -prev.eval;
      const playerAfter = isWhiteMove ? curr.eval : -curr.eval;
      const evalDrop = Math.round((playerBefore - playerAfter) * 100) / 100;
      const fullMoveNum = Math.ceil(i / 2);

      curr.alternativeBest = prev.bestMove || null;
      curr.evalBeforeMove = prev.eval;
      curr.evalAfterMove = curr.eval;

      let classification = 'good';
      if (evalDrop >= 2.0) {
        curr.tag = 'blunder';
        classification = 'Blunder';
        blunders++;
      } else if (evalDrop >= 1.0) {
        curr.tag = 'mistake';
        classification = 'Mistake';
        mistakes++;
      } else if (evalDrop >= 0.55) {
        curr.tag = 'inaccuracy';
        classification = 'Inaccuracy';
        inaccuracies++;
      } else if (
        evalDrop <= 0.1 &&
        prev.bestMove &&
        `${curr.from}${curr.to}` === `${prev.bestMove.from}${prev.bestMove.to}` &&
        Math.abs(playerAfter - playerBefore) >= 0.4
      ) {
        curr.tag = 'brilliant';
        classification = 'Brilliant / Engine Top Choice';
        greatMoves++;
      } else if (evalDrop <= 0.15 && playerAfter > playerBefore + 0.6) {
        curr.tag = 'great';
        classification = 'Great Move';
        greatMoves++;
      } else {
        curr.tag = null;
        classification = 'Good Move';
      }

      if (curr.turn === userColor) {
        userMoveCount++;
        const cpLoss = Math.max(0, evalDrop * 100);
        const moveAcc = Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * cpLoss) - 3.1669));
        userAccuracySum += moveAcc;
      }

      if (['Blunder', 'Mistake', 'Inaccuracy', 'Brilliant / Engine Top Choice', 'Great Move'].includes(classification)) {
        keyMoments.push({
          ply: i,
          moveNumber: fullMoveNum,
          side: isWhiteMove ? 'White' : 'Black',
          isUserMove: curr.turn === userColor,
          san: curr.san,
          from: curr.from,
          to: curr.to,
          classification,
          evalBefore: `${prev.eval >= 0 ? '+' : ''}${prev.eval.toFixed(1)}`,
          evalAfter: `${curr.eval >= 0 ? '+' : ''}${curr.eval.toFixed(1)}`,
          evalDrop,
          bestAlternativeSan: prev.bestMove?.san || 'N/A',
          bestAlternativeFrom: prev.bestMove?.from || '',
          bestAlternativeTo: prev.bestMove?.to || '',
          fenBefore: prev.fen,
        });
      }
    }

    const userAccuracy =
      userMoveCount > 0 ? Math.round(userAccuracySum / userMoveCount) : 85;

    setAnalyzingProgress(null);
    setGeneratingNarrative(true);

    const rankedMoments = [...keyMoments]
      .sort((a, b) => {
        const userBoostA = a.isUserMove ? 0.8 : 0;
        const userBoostB = b.isUserMove ? 0.8 : 0;
        return Math.abs(b.evalDrop) + userBoostB - (Math.abs(a.evalDrop) + userBoostA);
      })
      .slice(0, 6)
      .sort((a, b) => a.ply - b.ply);

    const compactMomentsForAi = rankedMoments.map((m) => ({
      ply: m.ply,
      move: `${m.moveNumber}${m.side === 'White' ? '.' : '...'} ${m.san}`,
      who: m.isUserMove ? 'User' : 'Opponent',
      type: m.classification,
      swing: `${m.evalBefore} to ${m.evalAfter}`,
      betterMove: m.bestAlternativeSan,
    }));

    const pgnMovesOnly = activeGame.pgn
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/\{[^}]*\}/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 1200);

    let generatedReport = null;

    try {
      const prompt = `You are a direct, plain-English chess coach reviewing a match for ${userColor === 'w' ? 'White' : 'Black'}.
Game: ${activeGame.white} (White) vs ${activeGame.black} (Black) | Result: ${activeGame.result} | Opening: ${activeGame.opening}.
Moves: ${pgnMovesOnly}

Key turning points from Stockfish:
${JSON.stringify(compactMomentsForAi)}

STRICT RULES:
- DO NOT recite statistics, half-move counts, or accuracy percentages. The user already sees those numbers in the boxes above.
- Speak like a real human coach sitting next to the player: explain the actual chess story—what they did well, what went wrong, and what to watch for next time.
- Avoid long chains of algebraic notation; describe piece ideas, king safety, and board control plainly.

Return ONLY valid JSON matching this exact structure:
{
  "headline": "Short 4-6 word title of how the game was won or lost",
  "whatWentWell": "2-3 sentences explaining specifically what the player handled well in this game (opening setup, active pieces, good finds).",
  "whatWentWrong": "2-3 sentences explaining the main mistake or habit that caused trouble or let the opponent back in.",
  "takeaway": "1-2 sentences with one concrete habit to apply in the next game.",
  "highlights": [
    {
      "ply": 14,
      "coachingNote": "2 clear, human sentences explaining why this move worked well OR why it gave away the advantage and what the better move achieved."
    }
  ]
}`;

      const rawNarrative = await callCoachAI(prompt, true);
      const stripped = rawNarrative.replace(/```json/gi, '').replace(/```/g, '').trim();
      const fIdx = stripped.indexOf('{');
      const lIdx = stripped.lastIndexOf('}');
      if (fIdx === -1 || lIdx <= fIdx) {
        throw new Error('AI Coach returned non-JSON text.');
      }
      const parsed = JSON.parse(stripped.slice(fIdx, lIdx + 1).replace(/,\s*([\]}])/g, '$1'));

      const noteByPly = new Map();
      if (Array.isArray(parsed.highlights)) {
        parsed.highlights.forEach((h) => {
          if (typeof h.ply === 'number' && h.coachingNote) {
            noteByPly.set(h.ply, h.coachingNote);
          }
        });
      }

      const paragraphs = [
        parsed.whatWentWell,
        parsed.whatWentWrong,
        parsed.takeaway,
      ].filter(Boolean);

      generatedReport = {
        headline: parsed.headline || `${activeGame.opening} · ${activeGame.result}`,
        narrativeParagraphs:
          paragraphs.length > 0
            ? paragraphs
            : ['Coach summary generated. Select a turning point below to inspect on the board.'],
        turningPoints: rankedMoments.map((m) => ({
          ply: m.ply,
          moveLabel: `${m.moveNumber}${m.side === 'White' ? '.' : '...'} ${m.san}`,
          badge: m.classification,
          side: m.side,
          isUserMove: m.isUserMove,
          evalSwing: `${m.evalBefore} → ${m.evalAfter}`,
          playedSan: m.san,
          playedFrom: m.from,
          playedTo: m.to,
          bestSan: m.bestAlternativeSan,
          bestFrom: m.bestAlternativeFrom,
          bestTo: m.bestAlternativeTo,
          fenBefore: m.fenBefore,
          coachingNote:
            noteByPly.get(m.ply) ||
            (m.classification.includes('Great') || m.classification.includes('Brilliant')
              ? `Strong move (${m.evalBefore} → ${m.evalAfter}) that kept pressure on the opponent.`
              : `This shifted the game (${m.evalBefore} → ${m.evalAfter}). Playing ${m.bestAlternativeSan} kept your pieces coordinated and avoided counterplay.`),
        })),
      };
    } catch (err) {
      console.error('AI Game Coach error:', err);
      notify(`Coach note warning: ${err.message}`);
      generatedReport = {
        headline: `${activeGame.opening} · ${activeGame.result}`,
        narrativeParagraphs: [
          `Could not reach the AI Coach (${err.message}). Check your Cloudflare Worker connection in settings, or click any turning point below to inspect the Red & Green arrows directly on the board.`,
        ],
        turningPoints: rankedMoments.map((m) => ({
          ply: m.ply,
          moveLabel: `${m.moveNumber}${m.side === 'White' ? '.' : '...'} ${m.san}`,
          badge: m.classification,
          side: m.side,
          isUserMove: m.isUserMove,
          evalSwing: `${m.evalBefore} → ${m.evalAfter}`,
          playedSan: m.san,
          playedFrom: m.from,
          playedTo: m.to,
          bestSan: m.bestAlternativeSan,
          bestFrom: m.bestAlternativeFrom,
          bestTo: m.bestAlternativeTo,
          fenBefore: m.fenBefore,
          coachingNote: `Evaluation shifted ${m.evalBefore} → ${m.evalAfter}. Engine preferred ${m.bestAlternativeSan}.`,
        })),
      };
    } finally {
      setGeneratingNarrative(false);
    }

    const updatedGameObject = {
      ...activeGame,
      frames: updatedFrames,
      analyzed: true,
      engineUsed: engineLabel,
      blunders,
      mistakes,
      inaccuracies,
      greatMoves,
      userAccuracy,
      gameReviewReport: generatedReport,
    };

    setGames((prev) =>
      prev.map((g) => (g.id === activeGame.id ? updatedGameObject : g))
    );

    if (user) {
      saveSingleGameAnalysisToFirestore(user, updatedGameObject);
    }

    if (generatedReport.turningPoints?.length > 0) {
      jumpToGameHighlight(generatedReport.turningPoints[0], 0);
    }
    notify(`Full Game Review saved (${userAccuracy}% accuracy)!`);
  };

  const jumpToGameHighlight = (tp, idx) => {
    if (!tp) return;
    setActiveHighlightIdx(idx);
    if (typeof tp.ply === 'number' && activeGame) {
      setCurrentPly(Math.min(tp.ply, activeGame.frames.length - 1));
    }

    const isPositiveMove =
      (tp.badge || '').toLowerCase().includes('great') ||
      (tp.badge || '').toLowerCase().includes('brilliant');

    setInspectedCard({
      title: `${tp.moveLabel} (${tp.badge})`,
      evalSwing: tp.evalSwing,
      fen: tp.fenBefore || null,
      badMove: isPositiveMove ? '' : tp.playedSan,
      badFrom: isPositiveMove ? '' : (tp.playedFrom || '').toLowerCase(),
      badTo: isPositiveMove ? '' : (tp.playedTo || '').toLowerCase(),
      bestMove: isPositiveMove ? tp.playedSan : tp.bestSan,
      bestFrom: (isPositiveMove ? tp.playedFrom : tp.bestFrom || '').toLowerCase(),
      bestTo: (isPositiveMove ? tp.playedTo : tp.bestTo || '').toLowerCase(),
      explanation: tp.coachingNote,
    });

    setMoveExplanation(`${tp.moveLabel} — ${tp.badge} (${tp.evalSwing}):\n${tp.coachingNote}`);
  };

  const handleExplainCurrentMove = async () => {
    if (!activeGame || !currentFrame) return;
    setLoadingMoveExplain(true);
    setMoveExplanation('');

    const prevFrame = currentPly > 0 ? activeGame.frames[currentPly - 1] : null;
    const isStart = currentPly === 0;
    const bestMoveHint =
      prevFrame?.bestMove?.san ||
      currentFrame.bestMove?.san ||
      'developing central pieces';

    const prompt = isStart
      ? `We are at the starting position of ${activeGame.white} vs ${activeGame.black} (${activeGame.opening}). Give a crisp 3-bullet plan for White and Black.`
      : `Analyze this position from ${activeGame.white} vs ${activeGame.black} (${activeGame.opening}).
FEN before move: ${prevFrame?.fen || currentFrame.fen}
Move played: ${currentFrame.turn === 'w' ? 'White' : 'Black'} played ${currentFrame.san} (from ${currentFrame.from} to ${currentFrame.to}).
Evaluation before: ${prevFrame?.eval ?? 0.2}, Evaluation after: ${currentFrame.eval}.
Stockfish top candidate: ${bestMoveHint}.
Explain in 3 concise, plain-English bullet points: (1) what ${currentFrame.san} accomplished or missed, (2) any tactical threats or hanging pieces on the board, and (3) how ${bestMoveHint} works.`;

    try {
      const reply = await callCoachAI(prompt, false);
      setMoveExplanation(reply);
    } catch (err) {
      setMoveExplanation(`Could not fetch explanation: ${err.message}`);
    } finally {
      setLoadingMoveExplain(false);
    }
  };

  // ==========================================================================
  // MULTI-GAME STOCKFISH TELEMETRY AGGREGATOR (Reuses Saved Evaluations!)
  // ==========================================================================
  const buildStockfishTelemetryDossier = async (targetGames) => {
    const needsFreshRun = targetGames.some((g) => !g.analyzed || !g.frames?.length);
    const sfWorker = needsFreshRun ? await createStockfishWorker() : null;
    const playerLower = (savedChessComUser || '').toLowerCase();

    const openingStats = {};
    const allUserBlunders = [];
    const recurringTacticalMisses = [];
    const phaseMetrics = {
      Opening: { moves: 0, cpLossSum: 0, blunders: 0 },
      Middlegame: { moves: 0, cpLossSum: 0, blunders: 0 },
      Endgame: { moves: 0, cpLossSum: 0, blunders: 0 },
    };
    let winningPositionsReached = 0;
    let winningPositionsConverted = 0;
    let totalCapturesOrChecks = 0;
    let totalUserMoves = 0;
    let totalGameLengthMoves = 0;
    let reusedCount = 0;
    let userRatingSum = 0;
    let userRatingCount = 0;

    try {
      for (let gIdx = 0; gIdx < targetGames.length; gIdx++) {
        const game = targetGames[gIdx];
        totalGameLengthMoves += Math.ceil((game.frames.length - 1) / 2);

        const hasSavedEvals = Boolean(game.analyzed && game.frames?.length > 1);
        if (hasSavedEvals) {
          reusedCount += 1;
          setBatchScanStatus(
            `Reusing saved analysis for game ${gIdx + 1}/${targetGames.length} (${game.opening})…`
          );
        } else {
          setBatchScanStatus(
            `Stockfish evaluating game ${gIdx + 1}/${targetGames.length} (${game.opening})…`
          );
        }

        const userIsBlack =
          playerLower && game.black.toLowerCase() === playerLower;
        const userColor = userIsBlack ? 'b' : 'w';

        const gameUserElo = parseInt(
          userColor === 'w' ? game.whiteElo : game.blackElo,
          10
        );
        if (Number.isFinite(gameUserElo) && gameUserElo > 100) {
          userRatingSum += gameUserElo;
          userRatingCount += 1;
        }

        let outcome = 'draw';
        if (game.result === '1-0') outcome = userColor === 'w' ? 'win' : 'loss';
        else if (game.result === '0-1') outcome = userColor === 'b' ? 'win' : 'loss';

        const openingKey = `${game.opening} (${userColor === 'w' ? 'White' : 'Black'})`;
        if (!openingStats[openingKey]) {
          openingStats[openingKey] = {
            opening: game.opening,
            color: userColor === 'w' ? 'White' : 'Black',
            games: 0,
            wins: 0,
            losses: 0,
            draws: 0,
            openingCpLossSum: 0,
            openingMoveCount: 0,
          };
        }
        openingStats[openingKey].games += 1;
        if (outcome === 'win') openingStats[openingKey].wins += 1;
        else if (outcome === 'loss') openingStats[openingKey].losses += 1;
        else openingStats[openingKey].draws += 1;

        const maxPly = Math.min(game.frames.length - 1, 50);
        const evals = new Array(maxPly + 1);

        if (hasSavedEvals) {
          for (let ply = 0; ply <= maxPly; ply++) {
            const frame = game.frames[ply];
            evals[ply] = {
              evalWhite: typeof frame.eval === 'number' ? frame.eval : 0,
              bestMoveUci: frame.bestMove
                ? `${frame.bestMove.from}${frame.bestMove.to}`
                : null,
            };
          }
        } else {
          for (let ply = 0; ply <= maxPly; ply++) {
            const frame = game.frames[ply];
            const isWhiteToMove = ply % 2 === 0;
            if (sfWorker) {
              const res = await evaluatePositionWithStockfish(sfWorker, frame.fen, isWhiteToMove, 8);
              evals[ply] = {
                evalWhite: res.evalWhite,
                bestMoveUci: res.bestMoveUci,
              };
              frame.eval = res.evalWhite;
              frame.mate = res.mate;
              frame.bestMove = res.bestMoveUci
                ? uciToReadableMove(frame.board, res.bestMoveUci)
                : null;
            } else {
              const hBest = findSuggestedBestMoveHeuristic(frame.board, isWhiteToMove);
              evals[ply] = {
                evalWhite: frame.eval,
                bestMoveUci: hBest ? `${hBest.from}${hBest.to}` : null,
              };
              frame.bestMove = hBest;
            }
          }
          game.analyzed = true;
          game.engineUsed = sfWorker ? 'Stockfish 10 WASM' : 'Material Heuristic';
        }

        let hadWinningAdvantage = false;
        for (let ply = 1; ply <= maxPly; ply++) {
          const currFrame = game.frames[ply];
          if (currFrame.turn !== userColor) continue;

          totalUserMoves += 1;
          if (currFrame.san.includes('x') || currFrame.san.includes('+')) {
            totalCapturesOrChecks += 1;
          }

          const prevFrame = game.frames[ply - 1];
          const prevEvalWhite = evals[ply - 1].evalWhite;
          const currEvalWhite = evals[ply].evalWhite;

          const userEvalBefore = userColor === 'w' ? prevEvalWhite : -prevEvalWhite;
          const userEvalAfter = userColor === 'w' ? currEvalWhite : -currEvalWhite;
          if (userEvalBefore >= 2.0) hadWinningAdvantage = true;

          const evalDrop = Math.round((userEvalBefore - userEvalAfter) * 100) / 100;
          const cpLoss = Math.max(0, Math.round(evalDrop * 100));

          const fullMoveNumber = Math.ceil(ply / 2);
          const phase = getGamePhase(ply, game.frames.length - 1);

          phaseMetrics[phase].moves += 1;
          phaseMetrics[phase].cpLossSum += cpLoss;
          if (evalDrop >= 2.0) phaseMetrics[phase].blunders += 1;

          if (fullMoveNumber <= 10) {
            openingStats[openingKey].openingCpLossSum += cpLoss;
            openingStats[openingKey].openingMoveCount += 1;
          }

          const bestUci = evals[ply - 1].bestMoveUci || '';
          const bestFrom = bestUci.slice(0, 2);
          const bestTo = bestUci.slice(2, 4);

          const record = {
            gameId: game.id,
            gameUrl: game.gameUrl,
            opponent: userColor === 'w' ? game.black : game.white,
            userColor: userColor === 'w' ? 'White' : 'Black',
            opening: game.opening,
            phase,
            moveNumber: fullMoveNumber,
            ply,
            fenBeforeMove: prevFrame.fen,
            badMoveSan: currFrame.san,
            badMoveFrom: currFrame.from || '',
            badMoveTo: currFrame.to || '',
            bestMoveUci: bestUci,
            bestMoveFrom: bestFrom,
            bestMoveTo: bestTo,
            evalBefore: `${userEvalBefore >= 0 ? '+' : ''}${userEvalBefore.toFixed(1)}`,
            evalAfter: `${userEvalAfter >= 0 ? '+' : ''}${userEvalAfter.toFixed(1)}`,
            evalDrop: evalDrop.toFixed(1),
          };

          if (evalDrop >= 1.5) {
            allUserBlunders.push(record);
            if (userEvalBefore >= 1.0 && evalDrop >= 2.0) {
              recurringTacticalMisses.push(record);
            }
          } else if (evalDrop >= 0.6 && allUserBlunders.length < 10) {
            allUserBlunders.push(record);
          }
        }

        if (hadWinningAdvantage) {
          winningPositionsReached += 1;
          if (outcome === 'win') winningPositionsConverted += 1;
        }
      }
    } finally {
      if (sfWorker) sfWorker.terminate();
    }

    const openingLeakSummary = Object.values(openingStats).map((o) => ({
      opening: o.opening,
      color: o.color,
      gamesPlayed: o.games,
      winLossDraw: `${o.wins}W-${o.losses}L-${o.draws}D`,
      winRatePct: Math.round((o.wins / Math.max(1, o.games)) * 100),
      avgCentipawnLossFirst10Moves:
        o.openingMoveCount > 0 ? Math.round(o.openingCpLossSum / o.openingMoveCount) : 0,
    }));

    allUserBlunders.sort((a, b) => parseFloat(b.evalDrop) - parseFloat(a.evalDrop));

    const phaseBreakdown = Object.entries(phaseMetrics).map(([phase, data]) => ({
      phase,
      movesAnalyzed: data.moves,
      avgCpLoss: data.moves > 0 ? Math.round(data.cpLossSum / data.moves) : 0,
      majorBlunders: data.blunders,
    }));

    const totalCpLossAllPhases =
      phaseMetrics.Opening.cpLossSum +
      phaseMetrics.Middlegame.cpLossSum +
      phaseMetrics.Endgame.cpLossSum;
    const totalMovesAllPhases =
      phaseMetrics.Opening.moves +
      phaseMetrics.Middlegame.moves +
      phaseMetrics.Endgame.moves;
    const overallAvgCpLoss =
      totalMovesAllPhases > 0
        ? Math.round(totalCpLossAllPhases / totalMovesAllPhases)
        : 0;
    const avgActualRating =
      userRatingCount > 0 ? Math.round(userRatingSum / userRatingCount) : null;
    const estimatedElo = estimateEloFromAcpl(overallAvgCpLoss, avgActualRating);

    const newlyScannedGames = targetGames.filter((g) => g.analyzed);
    if (newlyScannedGames.length > 0) {
      const updatedMap = new Map(newlyScannedGames.map((ng) => [ng.id, ng]));
      setGames((prev) => prev.map((g) => updatedMap.get(g.id) || g));
      if (user) {
        await saveGamesToFirestore(user, newlyScannedGames);
      }
    }

    return {
      gamesAnalyzed: targetGames.length,
      reusedSavedAnalyses: reusedCount,
      player: savedChessComUser || 'User',
      styleTelemetry: {
        avgGameLengthMoves: Math.round(totalGameLengthMoves / Math.max(1, targetGames.length)),
        forcingMoveRatePct: Math.round((totalCapturesOrChecks / Math.max(1, totalUserMoves)) * 100),
        winningAdvantageConversion: `${winningPositionsConverted}/${winningPositionsReached} games (+2.0 or better converted to wins)`,
        overallAvgCpLoss,
        avgActualRating,
        estimatedElo,
        phaseBreakdown,
      },
      openingLeakRates: openingLeakSummary,
      topWorstBlunders: allUserBlunders.slice(0, 6),
      missedWinningTactics: recurringTacticalMisses.slice(0, 4),
    };
  };

  function repairMalformattedJson(raw) {
    let cleaned = raw.trim();
    let inString = false;
    let escaped = false;
    let out = '';

    for (let i = 0; i < cleaned.length; i++) {
      const ch = cleaned[i];
      if (escaped) {
        out += ch;
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        out += ch;
        escaped = true;
        continue;
      }
      if (ch === '"') {
        inString = !inString;
        out += ch;
        continue;
      }
      if (inString && (ch === '\n' || ch === '\r')) {
        out += ' ';
        continue;
      }
      out += ch;
    }

    // Remove trailing commas before `]` or `}`
    out = out.replace(/,\s*([\]}])/g, '$1');
    return out;
  }

  function parseAuditJsonSafely(rawText) {
    if (!rawText || typeof rawText !== 'string') {
      throw new Error('Empty response from AI coach.');
    }
    const stripped = rawText
      .replace(/```json/gi, '')
      .replace(/```/g, '')
      .trim();

    const firstBrace = stripped.indexOf('{');
    const lastBrace = stripped.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      const rawObjSlice = stripped.slice(firstBrace, lastBrace + 1);
      let parsedObj;
      try {
        parsedObj = JSON.parse(rawObjSlice);
      } catch {
        parsedObj = JSON.parse(repairMalformattedJson(rawObjSlice));
      }
      if (parsedObj && Array.isArray(parsedObj.blunderCards)) {
        return {
          styleProfile: parsedObj.styleProfile || null,
          blunderCards: parsedObj.blunderCards,
        };
      }
    }

    const startIdx = stripped.indexOf('[');
    const endIdx = stripped.lastIndexOf(']');
    if (startIdx !== -1 && endIdx > startIdx) {
      const rawArrSlice = stripped.slice(startIdx, endIdx + 1);
      let parsedArr;
      try {
        parsedArr = JSON.parse(rawArrSlice);
      } catch {
        parsedArr = JSON.parse(repairMalformattedJson(rawArrSlice));
      }
      return {
        styleProfile: null,
        blunderCards: parsedArr,
      };
    }

    throw new Error('AI response did not contain valid audit JSON.');
  }

  const handleRunStructuredAudit = async () => {
    if (games.length === 0) return;
    setLoadingLongTerm(true);
    setInsightError('');
    setInsightCards([]);
    setStyleProfile(null);

    try {
      const recentGames = games.slice(0, auditSampleSize);
      const dossier = await buildStockfishTelemetryDossier(recentGames);
      setTelemetryDossier(dossier);

      setBatchScanStatus('Asking Gemini for overall style profile & blunder cards…');

      const prompt = `Analyze this aggregated Stockfish evaluation telemetry across ${dossier.gamesAnalyzed} games for ${dossier.player}.
Be direct, analytical, and concrete. Do NOT use cheerleading, horoscope flattery, or patronizing metaphors.

STOCKFISH TELEMETRY JSON:
${JSON.stringify(dossier, null, 2)}

TASK:
Return ONLY a single raw JSON object starting with { and ending with }. No markdown fences, no intro text.
It must contain TWO top-level keys:
1. "styleProfile": a thorough, data-backed coaching diagnosis of their overall playing style, concrete strengths, weaknesses, and actionable improvement tips based on forcingMoveRatePct, phaseBreakdown CP loss, openingLeakRates, and winningAdvantageConversion.
2. "blunderCards": 3 to 6 clickable cards for their worst blunders, missed winning tactics, or opening leaks.

EXACT JSON SCHEMA:
{
  "styleProfile": {
    "archetype": "Concise 3-5 word analytical label",
    "summary": "2-3 direct sentences describing their overall playing style, pace, and how their games typically unfold.",
    "strengths": [
      "Specific strength backed by their actual Stockfish numbers or opening results (1-2 sentences)",
      "Second concrete strength observed across these games (1-2 sentences)"
    ],
    "weaknesses": [
      "Specific recurring weakness backed by phase CP loss, opening leak rate, or conversion stats (1-2 sentences)",
      "Second concrete weakness costing them advantage (1-2 sentences)"
    ],
    "improvementTips": [
      "Actionable, concrete habit or calculation drill to fix their #1 weakness right now (1-2 sentences)",
      "Second specific adjustment for their openings or middlegame decisions (1-2 sentences)",
      "Third practical habit to convert winning positions cleanly (1-2 sentences)"
    ],
    "pillars": [
      {
        "label": "Opening & Structure",
        "finding": "2 concrete sentences citing their actual opening choices and early CP loss behavior."
      },
      {
        "label": "Middlegame & Calculation",
        "finding": "2 concrete sentences analyzing their forcing move rate, tactical alertness, and blunder triggers."
      },
      {
        "label": "Advantage Conversion & Endgame",
        "finding": "2 concrete sentences analyzing how well they close out winning positions and their late-game accuracy."
      }
    ],
    "primaryLeak": "1 direct sentence naming the single highest-impact habit costing them rating points right now."
  },
  "blunderCards": [
    {
      "title": "Short specific mistake summary",
      "category": "Opening Leak | Worst Blunder | Missed Winning Tactic",
      "opening": "Opening name",
      "evalSwing": "+1.5 to -3.2",
      "gameId": "Exact gameId from telemetry",
      "ply": 12,
      "fen": "Exact fenBeforeMove from telemetry",
      "badMove": "badMoveSan played",
      "badMoveFrom": "badMoveFrom square (e.g. e6)",
      "badMoveTo": "badMoveTo square (e.g. e5)",
      "bestMove": "Stockfish recommended move (e.g. Nf6 or g8->f6)",
      "bestMoveFrom": "bestMoveFrom square (e.g. g8)",
      "bestMoveTo": "bestMoveTo square (e.g. f6)",
      "explanation": "2-sentence concrete explanation of why the move lost evaluation and how the opponent punishes it."
    }
  ]
}`;

      const rawReply = await callCoachAI(prompt, true);
      const parsedAudit = parseAuditJsonSafely(rawReply);

      setStyleProfile(parsedAudit.styleProfile);
      setInsightCards(parsedAudit.blunderCards);

      await saveMultiGameAuditToStorage(user, {
        telemetryDossier: dossier,
        styleProfile: parsedAudit.styleProfile,
        insightCards: parsedAudit.blunderCards,
      });

      const reuseMsg =
        dossier.reusedSavedAnalyses > 0
          ? ` (reused ${dossier.reusedSavedAnalyses} saved game scans)`
          : '';
      notify(`Audit saved${reuseMsg}: style profile + ${parsedAudit.blunderCards.length} board cards ready.`);
    } catch (err) {
      console.error('Structured audit failed:', err);
      setInsightError(
        `${err.message || 'Failed to parse AI JSON cards.'} Check that your Cloudflare Worker or Gemini key is active.`
      );
    } finally {
      setLoadingLongTerm(false);
      setBatchScanStatus('');
    }
  };

  const handleInspectInsightCard = (card) => {
    const matchedGame =
      games.find((g) => g.id === card.gameId) ||
      games.find((g) => g.gameUrl === card.gameId) ||
      activeGame;

    if (matchedGame) {
      setSelectedGameId(matchedGame.id);
      if (typeof card.ply === 'number' && card.ply > 0) {
        setCurrentPly(Math.min(card.ply, matchedGame.frames.length - 1));
      }
    }

    const badFrom = card.badMoveFrom?.toLowerCase() || '';
    const badTo = card.badMoveTo?.toLowerCase() || '';
    let bestFrom = card.bestMoveFrom?.toLowerCase() || '';
    let bestTo = card.bestMoveTo?.toLowerCase() || '';

    if ((!bestFrom || !bestTo) && card.bestMove && card.bestMove.includes('->')) {
      const parts = card.bestMove.split('->');
      bestFrom = parts[0].trim().slice(-2).toLowerCase();
      bestTo = parts[1].trim().slice(0, 2).toLowerCase();
    }

    setInspectedCard({
      ...card,
      badFrom,
      badTo,
      bestFrom,
      bestTo,
    });

    setMoveExplanation(`${card.title} (${card.evalSwing}):\n${card.explanation}`);
    setActiveTab('review');
    notify(`Loaded position: ${card.title}`);
  };

  const handleBulkPgnImport = async () => {
    if (!bulkPgnInput.trim()) return;
    const parsed = parseBulkPgns(bulkPgnInput);
    setGames((prev) => [...parsed, ...prev]);
    setSelectedGameId(parsed[0].id);
    setCurrentPly(0);
    setInspectedCard(null);
    setBulkPgnInput('');
    setShowImportModal(false);
    if (user) {
      await saveGamesToFirestore(user, parsed);
    }
    notify(`Saved ${parsed.length} game(s) to your library.`);
  };

  // ==========================================================================
  // GATEKEEPER: GOOGLE SIGN-IN LOCK SCREEN
  // ==========================================================================
  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#141210] flex items-center justify-center text-[#F3EFEA]">
        <div className="flex items-center gap-3 font-serif text-lg">
          <Loader2 className="w-5 h-5 animate-spin text-[#5EA375]" />
          <span>Opening ChessHelper study room…</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#141210] text-[#F3EFEA] flex items-center justify-center p-5">
        <div className="max-w-md w-full bg-[#1D1916] border border-[#342C26] rounded-2xl p-7 sm:p-8 shadow-2xl">
          <div className="flex items-center justify-between mb-5">
            <ChessHelperLogo className="w-12 h-12" />
            <span className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase tracking-wider font-semibold text-[#5EA375] bg-[#16241B] border border-[#2A4735] px-2.5 py-1 rounded-full">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Private Study</span>
            </span>
          </div>
          <h1 className="font-serif text-3xl font-bold text-[#F3EFEA] mb-2">
            ChessHelper
          </h1>
          <p className="text-sm text-[#A89E94] leading-relaxed mb-6">
            Sign in with your authorized Google account to load your cloud game archive, run Stockfish telemetry audits, and inspect blunders visually.
          </p>

          {authError && (
            <div className="mb-4 p-3 rounded-lg bg-[#331816] border border-[#6E2C27] text-xs text-[#F5A8A2]">
              {authError}
            </div>
          )}

          <button
            onClick={handleGoogleSignIn}
            className="w-full flex items-center justify-center gap-2.5 bg-[#4E8B63] hover:bg-[#3F7552] text-[#F3EFEA] font-semibold text-sm py-3.5 px-4 rounded-xl transition cursor-pointer shadow-md"
          >
            <LogIn className="w-4 h-4" />
            <span>Sign in with Google</span>
          </button>
        </div>
      </div>
    );
  }

  // ==========================================================================
  // BOARD COORDINATE & DUAL RED/GREEN SVG ARROW HELPERS
  // ==========================================================================
  const ranks = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const files = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

  const getSquareCenterPct = (sq) => {
    const c = sqToCoords(sq);
    if (!c) return null;
    const displayCol = flipped ? 7 - c.c : c.c;
    const displayRow = flipped ? 7 - c.r : c.r;
    return {
      x: displayCol * 12.5 + 6.25,
      y: displayRow * 12.5 + 6.25,
    };
  };

  const prevFrameForArrows =
    activeGame && currentPly > 0 ? activeGame.frames[currentPly - 1] : null;

  const greenFromSq =
    inspectedCard?.bestFrom ||
    prevFrameForArrows?.bestMove?.from ||
    currentFrame?.bestMove?.from ||
    '';
  const greenToSq =
    inspectedCard?.bestTo ||
    prevFrameForArrows?.bestMove?.to ||
    currentFrame?.bestMove?.to ||
    '';
  const greenArrowStart = greenFromSq ? getSquareCenterPct(greenFromSq) : null;
  const greenArrowEnd = greenToSq ? getSquareCenterPct(greenToSq) : null;

  const isErrorTag = ['blunder', 'mistake', 'inaccuracy'].includes(currentFrame?.tag || '');
  const redFromSq =
    inspectedCard?.badFrom || (isErrorTag ? currentFrame.from : '');
  const redToSq =
    inspectedCard?.badTo || (isErrorTag ? currentFrame.to : '');
  const redArrowStart = redFromSq ? getSquareCenterPct(redFromSq) : null;
  const redArrowEnd = redToSq ? getSquareCenterPct(redToSq) : null;

  const gameTurningPoints = activeGame?.gameReviewReport?.turningPoints || [];

  return (
    <div className="min-h-screen bg-[#141210] text-[#F3EFEA] flex flex-col pb-safe">
      {toast && (
        <div className="fixed bottom-5 left-4 right-4 sm:left-auto sm:right-5 z-50 bg-[#25201C] border border-[#4E8B63] text-[#F3EFEA] text-xs font-medium px-4 py-3 rounded-xl shadow-2xl text-center sm:text-left">
          {toast}
        </div>
      )}

      {/* ==================================================================== */}
      {/* TOP SMOKED WALNUT HEADER                                             */}
      {/* ==================================================================== */}
      <header className="bg-[#1B1714] border-b border-[#302923] px-3.5 sm:px-5 py-2.5 sm:py-3 flex flex-wrap items-center justify-between gap-2.5 sticky top-0 z-30">
        <div className="flex items-center gap-3 sm:gap-5">
          <div className="flex items-center gap-2.5">
            <ChessHelperLogo className="w-9 h-9 shrink-0" />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-serif text-lg sm:text-xl font-bold tracking-tight text-[#F3EFEA]">
                  ChessHelper
                </h1>
                <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded-full bg-[#241F1B] border border-[#383029] text-[#6BB584]">
                  <Cloud className="w-2.5 h-2.5" />
                  {loadingCloudLibrary ? 'Loading…' : cloudStatus}
                </span>
              </div>
              <p className="text-[11px] text-[#9E9388] truncate max-w-[170px] sm:max-w-none">
                {savedChessComUser
                  ? `${savedChessComUser} · ${games.length} games`
                  : 'Connect Chess.com'}
              </p>
            </div>
          </div>

          <nav className="hidden md:flex items-center bg-[#141210] p-1 rounded-xl border border-[#302923]">
            <button
              onClick={() => setActiveTab('review')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                activeTab === 'review'
                  ? 'bg-[#26201C] text-[#6BB584] border border-[#3B322B]'
                  : 'text-[#9E9388] hover:text-[#F3EFEA]'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Game Review &amp; Breakdown</span>
            </button>
            <button
              onClick={() => setActiveTab('insights')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                activeTab === 'insights'
                  ? 'bg-[#26201C] text-[#6BB584] border border-[#3B322B]'
                  : 'text-[#9E9388] hover:text-[#F3EFEA]'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Multi-Game Audit ({games.length})</span>
            </button>
          </nav>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            onClick={handleInstallAndroidApp}
            className="flex items-center gap-1.5 bg-[#2A221B] hover:bg-[#362C23] text-[#E6A15C] border border-[#4A3A2C] px-2.5 sm:px-3 py-2 rounded-xl text-xs font-semibold transition cursor-pointer"
            title="Install ChessHelper as an Android App"
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Install App</span>
          </button>

          {savedChessComUser && (
            <button
              onClick={() => syncAllChessComGames(savedChessComUser, false)}
              disabled={syncingGames}
              className="flex items-center gap-1.5 bg-[#4E8B63] hover:bg-[#3F7552] disabled:opacity-60 text-[#F3EFEA] px-2.5 sm:px-3.5 py-2 rounded-xl text-xs font-semibold transition cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingGames ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">
                {syncingGames ? syncProgress || 'Syncing…' : 'Sync'}
              </span>
            </button>
          )}

          <button
            onClick={() => setShowImportModal(true)}
            className="flex items-center gap-1.5 bg-[#26201C] hover:bg-[#322A25] text-[#F3EFEA] border border-[#383029] px-2.5 sm:px-3 py-2 rounded-xl text-xs font-semibold transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">
              {savedChessComUser ? 'Chess.com' : 'Connect'}
            </span>
          </button>

          <button
            onClick={() => setShowSettingsModal(true)}
            className="flex items-center gap-1.5 bg-[#26201C] hover:bg-[#322A25] text-[#F3EFEA] border border-[#383029] p-2 sm:px-3 sm:py-2 rounded-xl text-xs font-medium transition cursor-pointer"
            title="Worker Settings"
          >
            <Settings className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Worker</span>
          </button>

          <button
            onClick={handleSignOut}
            title={`Signed in as ${user.email}`}
            className="flex items-center gap-1.5 bg-[#1B1714] hover:bg-[#26201C] text-[#9E9388] border border-[#302923] p-2 rounded-xl text-xs font-medium transition cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Mobile View Switcher Bar */}
        <div className="flex md:hidden w-full items-center gap-1.5 pt-1">
          <button
            onClick={() => setActiveTab('review')}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold border transition ${
              activeTab === 'review'
                ? 'bg-[#26201C] text-[#6BB584] border-[#4E8B63]'
                : 'bg-[#141210] text-[#9E9388] border-[#2C2520]'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Game Review</span>
          </button>
          <button
            onClick={() => setActiveTab('insights')}
            className={`flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold border transition ${
              activeTab === 'insights'
                ? 'bg-[#26201C] text-[#6BB584] border-[#4E8B63]'
                : 'bg-[#141210] text-[#9E9388] border-[#2C2520]'
            }`}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Multi-Game Audit ({games.length})</span>
          </button>
        </div>
      </header>

      {/* ==================================================================== */}
      {/* ONBOARDING BANNER IF NO GAMES SAVED YET                              */}
      {/* ==================================================================== */}
      {games.length === 0 && !loadingCloudLibrary && (
        <div className="max-w-xl mx-auto my-10 mx-4 sm:mx-auto bg-[#1D1916] border border-[#342C26] rounded-2xl p-6 sm:p-8 text-center shadow-xl">
          <ChessHelperLogo className="w-14 h-14 mx-auto mb-4" />
          <h2 className="font-serif text-2xl font-bold text-[#F3EFEA] mb-2">
            Connect Your Chess.com Account
          </h2>
          <p className="text-xs text-[#A89E94] leading-relaxed mb-5">
            Enter your Chess.com username once to download your entire game history to your Firebase cloud database.
          </p>
          <div className="flex flex-col sm:flex-row gap-2 max-w-md mx-auto">
            <input
              type="text"
              value={usernameInput}
              onChange={(e) => setUsernameInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && syncAllChessComGames(usernameInput, false)}
              placeholder="Your Chess.com username"
              className="flex-1 bg-[#141210] border border-[#383029] rounded-xl px-3.5 py-3 text-xs text-[#F3EFEA]"
            />
            <button
              onClick={() => syncAllChessComGames(usernameInput, false)}
              disabled={syncingGames}
              className="bg-[#4E8B63] hover:bg-[#3F7552] disabled:opacity-50 text-[#F3EFEA] px-5 py-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {syncingGames ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>{syncingGames ? 'Downloading…' : 'Download All'}</span>
            </button>
          </div>
          {syncProgress && (
            <p className="mt-3 text-[11px] font-mono text-[#6BB584]">{syncProgress}</p>
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* MOBILE SLIDE-OVER GAMES DRAWER                                       */}
      {/* ==================================================================== */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <div className="relative z-10 w-[85%] max-w-sm bg-[#1B1714] border-r border-[#342C26] h-full p-4 flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-serif font-bold text-base text-[#F3EFEA]">
                All Games ({games.length})
              </h2>
              <button
                onClick={() => setMobileDrawerOpen(false)}
                className="p-1.5 rounded-lg bg-[#26201C] text-[#A89E94]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              value={gameFilter}
              onChange={(e) => setGameFilter(e.target.value)}
              placeholder="Filter opponent, opening, date…"
              className="w-full mb-3 bg-[#141210] border border-[#342C26] rounded-xl px-3 py-2 text-xs text-[#F3EFEA]"
            />
            <div className="space-y-2 overflow-y-auto flex-1">
              {filteredGames.map((g) => {
                const isSelected = g.id === activeGame?.id;
                return (
                  <button
                    key={g.id}
                    onClick={() => {
                      setSelectedGameId(g.id);
                      setCurrentPly(0);
                      setInspectedCard(null);
                      setMoveExplanation('');
                      setMobileDrawerOpen(false);
                    }}
                    className={`w-full text-left p-3 rounded-xl border transition ${
                      isSelected
                        ? 'bg-[#28221D] border-[#4E8B63]'
                        : 'bg-[#161311] border-[#2C2520]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-[#F3EFEA] mb-0.5">
                      <span className="truncate">{g.white}</span>
                      <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[#2B241E] text-[#D98A3C]">
                        {g.result}
                      </span>
                    </div>
                    <div className="text-xs text-[#9E9388] truncate mb-1">vs. {g.black}</div>
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-[#6BB584] truncate font-medium">
                        {g.opening} · {g.date}
                      </span>
                      {g.analyzed && (
                        <span className="text-[#E6A15C] font-mono font-semibold shrink-0 ml-1">
                          {g.userAccuracy}%
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* VIEW 1: FULL GAME REVIEW, EVAL CURVE & NARRATIVE BREAKDOWN           */}
      {/* ==================================================================== */}
      {games.length > 0 && activeTab === 'review' && (
        <main className="flex-1 max-w-7xl w-full mx-auto p-3.5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
          {/* Mobile Quick Game Switcher Bar */}
          <div className="lg:hidden flex items-center justify-between gap-2 bg-[#1D1916] border border-[#342C26] rounded-xl p-2.5">
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-[#F3EFEA] truncate">
                {activeGame?.white} vs {activeGame?.black} ({activeGame?.result})
              </div>
              <div className="text-[11px] text-[#6BB584] truncate">
                {activeGame?.opening} · {activeGame?.date}
              </div>
            </div>
            <button
              onClick={() => setMobileDrawerOpen(true)}
              className="shrink-0 flex items-center gap-1.5 bg-[#2A231E] border border-[#3F352E] text-[#F3EFEA] px-3 py-2 rounded-lg text-xs font-semibold"
            >
              <ListFilter className="w-3.5 h-3.5 text-[#D98A3C]" />
              <span>Games ({games.length})</span>
            </button>
          </div>

          {/* LEFT COLUMN: SAVED GAMES LIBRARY (Desktop 3 cols) */}
          <aside className="hidden lg:flex lg:col-span-3 bg-[#1D1916] border border-[#302923] rounded-2xl p-4 flex-col max-h-[85vh]">
            <div className="flex items-center justify-between mb-2">
              <h2 className="font-serif font-bold text-sm text-[#F3EFEA]">
                All Games ({games.length})
              </h2>
              <button
                onClick={() => syncAllChessComGames(savedChessComUser, false)}
                disabled={syncingGames}
                className="text-[11px] text-[#6BB584] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${syncingGames ? 'animate-spin' : ''}`} />
                <span>Update</span>
              </button>
            </div>

            <input
              type="text"
              value={gameFilter}
              onChange={(e) => setGameFilter(e.target.value)}
              placeholder="Filter opponent, opening, date…"
              className="w-full mb-2.5 bg-[#141210] border border-[#302923] rounded-lg px-2.5 py-1.5 text-xs text-[#F3EFEA]"
            />

            <div className="space-y-2 overflow-y-auto pr-1 flex-1">
              {filteredGames.map((g, idx) => {
                const isSelected = g.id === activeGame?.id;
                return (
                  <button
                    key={g.id}
                    onClick={() => {
                      setSelectedGameId(g.id);
                      setCurrentPly(0);
                      setInspectedCard(null);
                      setMoveExplanation('');
                    }}
                    className={`w-full text-left p-3 rounded-xl border transition cursor-pointer ${
                      isSelected
                        ? 'bg-[#28221D] border-[#4E8B63]'
                        : 'bg-[#161311] border-[#2A241F] hover:bg-[#221D19]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-[#F3EFEA] mb-0.5">
                      <span className="truncate">
                        {idx === 0 && (
                          <span className="text-[9px] font-mono uppercase bg-[#4E8B63]/25 text-[#6BB584] px-1.5 py-0.5 rounded mr-1.5">
                            Latest
                          </span>
                        )}
                        {g.white}
                      </span>
                      <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[#2B241E] text-[#D98A3C]">
                        {g.result}
                      </span>
                    </div>
                    <div className="text-xs text-[#9E9388] truncate mb-1">
                      vs. {g.black}
                    </div>
                    <div className="text-[10px] text-[#6BB584] truncate mb-1 font-medium">
                      {g.opening}
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-[#7D7369] font-mono">
                      <span>{g.date}</span>
                      {g.analyzed ? (
                        <span className="text-[#6BB584] font-semibold">
                          ✓ {g.userAccuracy}% · {g.blunders}B
                        </span>
                      ) : (
                        <span>{Math.floor((g.frames.length - 1) / 2)}m</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* CENTER COLUMN: INTERACTIVE CHESSBOARD, EVAL CURVE & PLAYBACK (5 cols) */}
          <section className="lg:col-span-5 flex flex-col items-center">
            {inspectedCard && (
              <div className="w-full max-w-[460px] mb-2 p-2.5 rounded-xl bg-[#241F1B] border border-[#4E8B63] flex items-center justify-between gap-2 text-xs">
                <div className="truncate">
                  {inspectedCard.badMove && (
                    <span className="font-bold text-[#F27D74] mr-2">
                      Red: {inspectedCard.badMove}
                    </span>
                  )}
                  {inspectedCard.bestMove && (
                    <span className="font-bold text-[#6BB584]">
                      Green: {inspectedCard.bestMove}
                    </span>
                  )}
                </div>
                <button
                  onClick={() => setInspectedCard(null)}
                  className="text-[11px] underline text-[#A89E94] hover:text-[#F3EFEA] shrink-0 cursor-pointer"
                >
                  Clear Pin
                </button>
              </div>
            )}

            <div className="w-full max-w-[460px] flex items-center justify-between px-1 py-1.5 text-xs font-semibold text-[#F3EFEA]">
              <span className="truncate">
                {flipped ? activeGame?.white : activeGame?.black}{' '}
                <span className="text-[#8E8378] font-mono font-normal">
                  ({flipped ? activeGame?.whiteElo || '—' : activeGame?.blackElo || '—'})
                </span>
              </span>
              <span className="font-mono text-xs px-2 py-0.5 rounded bg-[#1D1916] border border-[#342C26] text-[#E6A15C]">
                {inspectedCard
                  ? `Swing: ${inspectedCard.evalSwing}`
                  : currentFrame?.mate !== null
                  ? `M${Math.abs(currentFrame.mate)}`
                  : `Eval: ${currentFrame?.eval > 0 ? `+${currentFrame.eval}` : currentFrame?.eval}`}
              </span>
            </div>

            {/* Smoked Walnut & Birch Tournament Board */}
            <div className="relative w-full max-w-[460px] aspect-square rounded-xl overflow-hidden border-[3px] border-[#3D332B] shadow-2xl select-none">
              <div className="grid grid-cols-8 grid-rows-8 w-full h-full">
                {ranks.map((r, rIdx) =>
                  files.map((c, cIdx) => {
                    const isDark = (r + c) % 2 === 1;
                    const sqName = coordsToSq(r, c);
                    const piece = displayedBoard[r][c] || '';
                    const isLastMove =
                      !inspectedCard &&
                      (currentFrame?.from === sqName || currentFrame?.to === sqName);

                    return (
                      <div
                        key={sqName}
                        className={`relative flex items-center justify-center ${
                          isDark ? 'bg-[#6B533E]' : 'bg-[#D6C7B2]'
                        }`}
                      >
                        {isLastMove && (
                          <div className="absolute inset-0 bg-[#E6A15C]/45 pointer-events-none" />
                        )}

                        {cIdx === 0 && (
                          <span
                            className={`absolute top-0.5 left-1 text-[10px] font-mono font-bold ${
                              isDark ? 'text-[#D6C7B2]' : 'text-[#6B533E]'
                            }`}
                          >
                            {8 - r}
                          </span>
                        )}

                        {rIdx === 7 && (
                          <span
                            className={`absolute bottom-0.5 right-1 text-[10px] font-mono font-bold ${
                              isDark ? 'text-[#D6C7B2]' : 'text-[#6B533E]'
                            }`}
                          >
                            {String.fromCharCode(97 + c)}
                          </span>
                        )}

                        {piece && (
                          <span
                            className={`relative z-10 text-[38px] sm:text-[44px] leading-none ${
                              isWhitePiece(piece)
                                ? 'text-[#FAF7F2] [text-shadow:0_2px_3px_rgba(0,0,0,0.85)]'
                                : 'text-[#181512] [text-shadow:0_1px_1px_rgba(255,255,255,0.2)]'
                            }`}
                          >
                            {PIECE_UNICODE[piece]}
                          </span>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* SVG Overlay for Red (Bad Move) & Green (Stockfish Best Move) Arrows */}
              {((redArrowStart && redArrowEnd) || (greenArrowStart && greenArrowEnd)) && (
                <svg
                  viewBox="0 0 100 100"
                  className="absolute inset-0 w-full h-full pointer-events-none z-20"
                >
                  <defs>
                    <marker
                      id="redArrowHead"
                      markerWidth="4"
                      markerHeight="4"
                      refX="2.5"
                      refY="2"
                      orient="auto"
                    >
                      <polygon points="0 0, 4 2, 0 4" fill="#E53935" opacity="0.95" />
                    </marker>
                    <marker
                      id="greenArrowHead"
                      markerWidth="4"
                      markerHeight="4"
                      refX="2.5"
                      refY="2"
                      orient="auto"
                    >
                      <polygon points="0 0, 4 2, 0 4" fill="#43A047" opacity="0.95" />
                    </marker>
                  </defs>

                  {redArrowStart && redArrowEnd && (
                    <line
                      x1={redArrowStart.x}
                      y1={redArrowStart.y}
                      x2={redArrowEnd.x}
                      y2={redArrowEnd.y}
                      stroke="#E53935"
                      strokeWidth="2.1"
                      strokeOpacity="0.92"
                      markerEnd="url(#redArrowHead)"
                    />
                  )}

                  {greenArrowStart && greenArrowEnd && (
                    <line
                      x1={greenArrowStart.x}
                      y1={greenArrowStart.y}
                      x2={greenArrowEnd.x}
                      y2={greenArrowEnd.y}
                      stroke="#43A047"
                      strokeWidth="2.1"
                      strokeOpacity="0.95"
                      markerEnd="url(#greenArrowHead)"
                    />
                  )}
                </svg>
              )}
            </div>

            <div className="w-full max-w-[460px] flex items-center justify-between px-1 py-1.5 text-xs font-semibold text-[#F3EFEA]">
              <span className="truncate">
                {flipped ? activeGame?.black : activeGame?.white}{' '}
                <span className="text-[#8E8378] font-mono font-normal">
                  ({flipped ? activeGame?.blackElo || '—' : activeGame?.whiteElo || '—'})
                </span>
              </span>
              <button
                onClick={() => setFlipped((f) => !f)}
                className="text-[11px] text-[#A89E94] hover:text-[#F3EFEA] underline cursor-pointer"
              >
                Flip board
              </button>
            </div>

            {/* CLICKABLE EVALUATION CURVE */}
            {activeGame && activeGame.frames.length > 2 && (
              <div className="w-full max-w-[460px] mt-1 bg-[#1D1916] border border-[#302923] rounded-xl p-2.5">
                <div className="flex items-center justify-between text-[10px] font-mono text-[#9E9388] mb-1">
                  <span>EVALUATION CURVE (TAP TO JUMP)</span>
                  {activeGame.userAccuracy !== null && (() => {
                    const isBlackUser =
                      savedChessComUser &&
                      activeGame.black.toLowerCase() === savedChessComUser.toLowerCase();
                    const gameEloAnchor = parseInt(
                      isBlackUser ? activeGame.blackElo : activeGame.whiteElo,
                      10
                    );
                    const gameEstElo = estimateEloFromAccuracy(
                      activeGame.userAccuracy,
                      Number.isFinite(gameEloAnchor) ? gameEloAnchor : null
                    );
                    return (
                      <span className="flex items-center gap-2">
                        <span className="text-[#6BB584] font-bold">
                          Accuracy: {activeGame.userAccuracy}%
                        </span>
                        <span className="text-[#E6A15C] font-bold bg-[#2B2219] border border-[#473728] px-1.5 py-0.5 rounded">
                          Est. ~{gameEstElo}
                        </span>
                      </span>
                    );
                  })()}
                </div>
                <svg
                  viewBox={`0 0 ${Math.max(10, activeGame.frames.length - 1)} 40`}
                  preserveAspectRatio="none"
                  className="w-full h-12 rounded-lg overflow-hidden bg-[#141210] border border-[#2A241F] cursor-pointer"
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const pct = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                    const targetPly = Math.round(pct * (activeGame.frames.length - 1));
                    setInspectedCard(null);
                    setCurrentPly(targetPly);
                  }}
                >
                  <line
                    x1="0"
                    y1="20"
                    x2={activeGame.frames.length - 1}
                    y2="20"
                    stroke="#362E28"
                    strokeWidth="0.4"
                  />
                  <polygon
                    fill="#6BB584"
                    fillOpacity="0.32"
                    points={[
                      `0,20`,
                      ...activeGame.frames.map((f, idx) => {
                        const clamped = Math.max(-6, Math.min(6, f.eval || 0));
                        const y = 20 - (clamped / 6) * 18;
                        return `${idx},${y.toFixed(2)}`;
                      }),
                      `${activeGame.frames.length - 1},20`,
                    ].join(' ')}
                  />
                  <polyline
                    fill="none"
                    stroke="#E6DFD6"
                    strokeWidth="0.55"
                    points={activeGame.frames
                      .map((f, idx) => {
                        const clamped = Math.max(-6, Math.min(6, f.eval || 0));
                        const y = 20 - (clamped / 6) * 18;
                        return `${idx},${y.toFixed(2)}`;
                      })
                      .join(' ')}
                  />
                  <line
                    x1={currentPly}
                    y1="0"
                    x2={currentPly}
                    y2="40"
                    stroke="#E6A15C"
                    strokeWidth="0.7"
                  />
                </svg>
              </div>
            )}

            {/* Thumb-Friendly Playback & Full Game Review Trigger */}
            <div className="w-full max-w-[460px] mt-2 bg-[#1D1916] border border-[#342C26] rounded-xl p-2 flex items-center justify-between gap-1.5">
              <div className="flex items-center gap-0.5 sm:gap-1">
                <button
                  onClick={() => {
                    setInspectedCard(null);
                    setCurrentPly(0);
                  }}
                  className="p-2.5 sm:p-2 rounded-lg hover:bg-[#2A231E] active:bg-[#332B25] text-[#F3EFEA]"
                  title="Start of game"
                >
                  <SkipBack className="w-4 h-4" />
                </button>
                <button
                  onClick={() => {
                    setInspectedCard(null);
                    setCurrentPly((p) => Math.max(0, p - 1));
                  }}
                  className="p-2.5 sm:p-2 rounded-lg hover:bg-[#2A231E] active:bg-[#332B25] text-[#F3EFEA]"
                  title="Previous move"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="font-mono text-xs px-1.5 text-[#9E9388]">
                  {currentPly}/{(activeGame?.frames.length || 1) - 1}
                </span>
                <button
                  onClick={() => {
                    setInspectedCard(null);
                    setCurrentPly((p) =>
                      Math.min((activeGame?.frames.length || 1) - 1, p + 1)
                    );
                  }}
                  className="p-2.5 sm:p-2 rounded-lg hover:bg-[#2A231E] active:bg-[#332B25] text-[#F3EFEA]"
                  title="Next move"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  onClick={() => {
                    setInspectedCard(null);
                    setCurrentPly((activeGame?.frames.length || 1) - 1);
                  }}
                  className="p-2.5 sm:p-2 rounded-lg hover:bg-[#2A231E] active:bg-[#332B25] text-[#F3EFEA]"
                  title="End of game"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
              </div>

              <button
                onClick={analyzeActiveGameWithStockfish}
                disabled={!!analyzingProgress || generatingNarrative}
                className="bg-[#4E8B63] hover:bg-[#3F7552] disabled:opacity-60 text-[#F3EFEA] text-xs font-semibold px-3 py-2.5 sm:py-2 rounded-lg flex items-center gap-1.5 transition cursor-pointer shrink-0"
              >
                {analyzingProgress || generatingNarrative ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Award className="w-3.5 h-3.5" />
                )}
                <span>
                  {analyzingProgress
                    ? `Eval ${analyzingProgress.current}/${analyzingProgress.total}`
                    : generatingNarrative
                    ? 'Writing Story…'
                    : activeGame?.analyzed
                    ? 'Re-Run Review'
                    : 'Full Game Review'}
                </span>
              </button>
            </div>
          </section>

          {/* RIGHT COLUMN: MATCH BREAKDOWN NARRATIVE, HIGHLIGHTS & MOVE SHEET (4 cols) */}
          <section className="lg:col-span-4 flex flex-col gap-4 lg:max-h-[85vh] overflow-y-auto pr-0.5">
            <div className="bg-[#1D1916] border border-[#302923] rounded-2xl p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[#6BB584]">
                  <Sparkles className="w-4 h-4" />
                  <h3 className="font-serif font-bold text-sm">Full Match Breakdown</h3>
                </div>
                {gameTurningPoints.length > 0 && (
                  <button
                    onClick={() => {
                      const nextIdx = (activeHighlightIdx + 1) % gameTurningPoints.length;
                      jumpToGameHighlight(gameTurningPoints[nextIdx], nextIdx);
                    }}
                    className="bg-[#D98A3C] hover:bg-[#C47930] text-[#141210] text-xs font-bold px-2.5 py-1 rounded-lg flex items-center gap-1 transition cursor-pointer"
                  >
                    <Play className="w-3 h-3 fill-current" />
                    <span>
                      {activeHighlightIdx === -1
                        ? 'Start Highlights'
                        : `Next Highlight (${activeHighlightIdx + 1}/${gameTurningPoints.length})`}
                    </span>
                  </button>
                )}
              </div>

              {activeGame?.analyzed && (
                <div className="grid grid-cols-4 gap-1.5 text-center font-mono text-[11px]">
                  <div className="bg-[#16241B] border border-[#2A4735] rounded-lg py-1.5">
                    <div className="font-bold text-[#6BB584]">{activeGame.greatMoves}</div>
                    <div className="text-[9px] text-[#9E9388]">Great</div>
                  </div>
                  <div className="bg-[#2B241A] border border-[#4D3D27] rounded-lg py-1.5">
                    <div className="font-bold text-[#E6A15C]">{activeGame.inaccuracies}</div>
                    <div className="text-[9px] text-[#9E9388]">Inacc.</div>
                  </div>
                  <div className="bg-[#2E2017] border border-[#593824] rounded-lg py-1.5">
                    <div className="font-bold text-[#F29D52]">{activeGame.mistakes}</div>
                    <div className="text-[9px] text-[#9E9388]">Mistake</div>
                  </div>
                  <div className="bg-[#331816] border border-[#6E2C27] rounded-lg py-1.5">
                    <div className="font-bold text-[#F27D74]">{activeGame.blunders}</div>
                    <div className="text-[9px] text-[#9E9388]">Blunder</div>
                  </div>
                </div>
              )}

              {activeGame?.gameReviewReport ? (
                <div className="space-y-3">
                  <div className="bg-[#141210] border border-[#2C2520] rounded-xl p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-serif font-bold text-sm text-[#F3EFEA]">
                        {activeGame.gameReviewReport.headline}
                      </div>
                      <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-[#16241B] text-[#6BB584] shrink-0">
                        Saved Review
                      </span>
                    </div>
                    <div className="space-y-2.5">
                      {(
                        activeGame.gameReviewReport.narrativeParagraphs ||
                        (activeGame.gameReviewReport.narrativeSummary
                          ? [activeGame.gameReviewReport.narrativeSummary]
                          : [])
                      ).map((para, pIdx) => (
                        <p key={pIdx} className="text-xs text-[#D8CFC6] leading-6">
                          {para}
                        </p>
                      ))}
                    </div>
                  </div>

                  {/* Highlight-by-Highlight Turning Point Cards */}
                  <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                    {gameTurningPoints.map((tp, idx) => {
                      const isPositive =
                        (tp.badge || '').toLowerCase().includes('great') ||
                        (tp.badge || '').toLowerCase().includes('brilliant');
                      const isSelectedTp = activeHighlightIdx === idx;

                      return (
                        <button
                          key={idx}
                          onClick={() => jumpToGameHighlight(tp, idx)}
                          className={`w-full text-left p-3 rounded-xl border transition cursor-pointer ${
                            isSelectedTp
                              ? 'bg-[#28221D] border-[#4E8B63]'
                              : 'bg-[#141210] border-[#2C2520] hover:border-[#4A3F37]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="font-mono text-xs font-bold text-[#F3EFEA]">
                              {tp.moveLabel}
                            </span>
                            <span
                              className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded ${
                                isPositive
                                  ? 'bg-[#16241B] text-[#6BB584]'
                                  : 'bg-[#331816] text-[#F27D74]'
                              }`}
                            >
                              {tp.badge} ({tp.evalSwing})
                            </span>
                          </div>
                          <p className="text-xs text-[#D8CFC6] leading-5 mb-1.5">
                            {tp.coachingNote}
                          </p>
                          {!isPositive && tp.bestSan && (
                            <div className="text-[11px] font-mono text-[#6BB584]">
                              Better was: <strong>{tp.bestSan}</strong>
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="bg-[#141210] border border-[#2C2520] rounded-xl p-3.5 text-xs text-[#9E9388] leading-6">
                  Tap <strong>"Full Game Review"</strong> below the board to run a complete Stockfish evaluation curve across this match and get a saved AI highlight-by-highlight narrative of your best moves, mistakes, and blunders.
                </div>
              )}
            </div>

            {/* MOVE SHEET */}
            <div className="bg-[#1D1916] border border-[#302923] rounded-2xl p-4 max-h-60 overflow-y-auto">
              <div className="flex items-center justify-between mb-2">
                <h3 className="font-serif font-bold text-sm text-[#F3EFEA]">
                  Move Sheet
                </h3>
                <button
                  onClick={handleExplainCurrentMove}
                  disabled={loadingMoveExplain}
                  className="text-[11px] font-semibold text-[#6BB584] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  {loadingMoveExplain ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Sparkles className="w-3 h-3" />
                  )}
                  <span>Explain Current Move</span>
                </button>
              </div>

              {moveExplanation && (
                <div className="mb-3 text-xs text-[#E6DFD6] leading-6 whitespace-pre-wrap bg-[#141210] p-3 rounded-xl border border-[#2C2520]">
                  {moveExplanation}
                </div>
              )}

              <div className="grid grid-cols-2 gap-1 font-mono text-xs">
                {activeGame?.frames.slice(1).map((frame, idx) => {
                  const moveNum = Math.floor(idx / 2) + 1;
                  const isWhite = idx % 2 === 0;
                  const isActive = frame.ply === currentPly;

                  return (
                    <button
                      key={frame.ply}
                      onClick={() => {
                        setInspectedCard(null);
                        setCurrentPly(frame.ply);
                        setMoveExplanation('');
                      }}
                      className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition cursor-pointer ${
                        isActive
                          ? 'bg-[#4E8B63] text-[#F3EFEA] font-semibold'
                          : 'hover:bg-[#28221D] text-[#D8CFC6]'
                      }`}
                    >
                      <span>
                        <span className="opacity-55 mr-1.5">
                          {isWhite ? `${moveNum}.` : `${moveNum}...`}
                        </span>
                        {frame.san}
                      </span>

                      {frame.tag === 'blunder' && (
                        <span className="text-[10px] px-1.5 rounded bg-[#C62828] text-white">
                          ??
                        </span>
                      )}
                      {frame.tag === 'mistake' && (
                        <span className="text-[10px] px-1.5 rounded bg-[#D98A3C] text-white">
                          ?
                        </span>
                      )}
                      {frame.tag === 'inaccuracy' && (
                        <span className="text-[10px] px-1.5 rounded bg-[#8C6D3F] text-white">
                          ?!
                        </span>
                      )}
                      {(frame.tag === 'great' || frame.tag === 'brilliant') && (
                        <span className="text-[10px] px-1.5 rounded bg-[#388E3C] text-white">
                          {frame.tag === 'brilliant' ? '!!' : '!'}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        </main>
      )}

      {/* ==================================================================== */}
      {/* VIEW 2: MULTI-GAME STOCKFISH TELEMETRY AGGREGATOR                    */}
      {/* ==================================================================== */}
      {games.length > 0 && activeTab === 'insights' && (
        <main className="flex-1 max-w-5xl w-full mx-auto p-4 sm:p-6 space-y-5 sm:space-y-6">
          <div className="bg-[#1D1916] border border-[#302923] rounded-2xl p-5 sm:p-6 shadow-lg">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-serif text-xl sm:text-2xl font-bold text-[#F3EFEA]">
                  {Math.min(games.length, auditSampleSize)}-Game Stockfish Telemetry &amp; Blunder Cards
                </h2>
                <p className="text-xs text-[#9E9388] mt-1">
                  Aggregates Stockfish evaluations across your last {Math.min(games.length, auditSampleSize)} games (reusing any already-reviewed games instantly).
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <div className="flex items-center bg-[#141210] border border-[#302923] rounded-xl p-1 text-xs font-mono">
                  {[15, 20, 30].map((count) => (
                    <button
                      key={count}
                      type="button"
                      disabled={loadingLongTerm}
                      onClick={() => setAuditSampleSize(count)}
                      className={`px-2.5 py-1.5 rounded-lg font-semibold transition cursor-pointer ${
                        auditSampleSize === count
                          ? 'bg-[#28221D] text-[#6BB584] border border-[#3B322B]'
                          : 'text-[#9E9388] hover:text-[#F3EFEA]'
                      }`}
                    >
                      {count}g
                    </button>
                  ))}
                </div>

                <button
                  onClick={handleRunStructuredAudit}
                  disabled={loadingLongTerm || games.length === 0}
                  className="flex-1 sm:flex-initial justify-center bg-[#4E8B63] hover:bg-[#3F7552] disabled:opacity-50 text-[#F3EFEA] text-xs font-semibold px-4 py-3 sm:py-2.5 rounded-xl flex items-center gap-2 transition cursor-pointer"
                >
                  {loadingLongTerm ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>{batchScanStatus || 'Running Stockfish Audit…'}</span>
                    </>
                  ) : (
                    <>
                      <Cpu className="w-4 h-4" />
                      <span>Run Stockfish + AI Audit</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {insightError && (
              <div className="mt-4 p-3 rounded-xl bg-[#331816] border border-[#6E2C27] text-xs text-[#F5A8A2]">
                {insightError}
              </div>
            )}
          </div>

          {/* OVERALL PLAYING STYLE PROFILE */}
          {styleProfile && (
            <div className="bg-[#1D1916] border border-[#302923] rounded-2xl p-5 sm:p-6 shadow-lg space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#2E2722] pb-4">
                <div>
                  <span className="text-[10px] font-mono uppercase tracking-wider px-2.5 py-0.5 rounded bg-[#16241B] border border-[#2A4735] text-[#6BB584] font-semibold">
                    AI Coach: Saved Game Style &amp; Diagnosis
                  </span>
                  <h3 className="font-serif text-xl font-bold text-[#F3EFEA] mt-2">
                    {styleProfile.archetype}
                  </h3>
                  <p className="text-[13px] text-[#D8CFC6] leading-6 mt-1.5 max-w-3xl">
                    {styleProfile.summary}
                  </p>
                </div>

                {telemetryDossier?.styleTelemetry && (
                  <div className="flex flex-wrap gap-2 text-[11px] font-mono">
                    {telemetryDossier.styleTelemetry.estimatedElo && (
                      <div className="bg-[#241E17] border border-[#4F3D29] px-3 py-2 rounded-xl">
                        <div className="text-[#E6A15C] text-[10px]">Estimated Elo</div>
                        <div className="font-bold text-[#F3EFEA]">
                          ~{telemetryDossier.styleTelemetry.estimatedElo}
                          {telemetryDossier.styleTelemetry.avgActualRating && (
                            <span className="text-[#9E9388] font-normal ml-1">
                              (Actual: {telemetryDossier.styleTelemetry.avgActualRating})
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                    <div className="bg-[#141210] border border-[#2E2722] px-3 py-2 rounded-xl">
                      <div className="text-[#8E8378] text-[10px]">Forcing Moves</div>
                      <div className="font-bold text-[#F3EFEA]">
                        {telemetryDossier.styleTelemetry.forcingMoveRatePct}% captures/checks
                      </div>
                    </div>
                    <div className="bg-[#141210] border border-[#2E2722] px-3 py-2 rounded-xl">
                      <div className="text-[#8E8378] text-[10px]">Avg Length</div>
                      <div className="font-bold text-[#F3EFEA]">
                        {telemetryDossier.styleTelemetry.avgGameLengthMoves} moves
                      </div>
                    </div>
                    <div className="bg-[#141210] border border-[#2E2722] px-3 py-2 rounded-xl">
                      <div className="text-[#8E8378] text-[10px]">+2.0 Conversion</div>
                      <div className="font-bold text-[#E6A15C]">
                        {telemetryDossier.styleTelemetry.winningAdvantageConversion}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {(Array.isArray(styleProfile.strengths) || Array.isArray(styleProfile.weaknesses)) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="bg-[#15211A] border border-[#274232] rounded-xl p-4">
                    <div className="text-xs font-mono font-bold text-[#6BB584] uppercase tracking-wide mb-2">
                      Core Strengths
                    </div>
                    <ul className="space-y-2 text-[13px] text-[#D2E8D9] leading-6 list-disc pl-4">
                      {(styleProfile.strengths || []).map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="bg-[#291715] border border-[#542824] rounded-xl p-4">
                    <div className="text-xs font-mono font-bold text-[#F27D74] uppercase tracking-wide mb-2">
                      Key Weaknesses
                    </div>
                    <ul className="space-y-2 text-[13px] text-[#F5D2CF] leading-6 list-disc pl-4">
                      {(styleProfile.weaknesses || []).map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

              {Array.isArray(styleProfile.improvementTips) && styleProfile.improvementTips.length > 0 && (
                <div className="bg-[#141210] border border-[#2E2722] rounded-xl p-4">
                  <div className="text-xs font-mono font-bold text-[#E6A15C] uppercase tracking-wide mb-2">
                    Actionable Improvement Tips
                  </div>
                  <ol className="space-y-2 text-[13px] text-[#E6DFD6] leading-6 list-decimal pl-5">
                    {styleProfile.improvementTips.map((tip, idx) => (
                      <li key={idx}>{tip}</li>
                    ))}
                  </ol>
                </div>
              )}

              {Array.isArray(styleProfile.pillars) && styleProfile.pillars.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {styleProfile.pillars.map((pillar, i) => (
                    <div
                      key={i}
                      className="bg-[#141210] border border-[#2E2722] rounded-xl p-4"
                    >
                      <div className="text-xs font-mono font-bold text-[#6BB584] uppercase tracking-wide mb-1.5">
                        {pillar.label}
                      </div>
                      <p className="text-[13px] text-[#D8CFC6] leading-6">
                        {pillar.finding}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {styleProfile.primaryLeak && (
                <div className="bg-[#291715] border border-[#542824] rounded-xl px-4 py-3 text-xs text-[#F27D74] flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <strong className="font-mono uppercase mr-1.5">Primary Rating Leak:</strong>
                    <span className="text-[13px] text-[#F5D2CF]">{styleProfile.primaryLeak}</span>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* OPENING LEAK RATE TABLE */}
          {telemetryDossier?.openingLeakRates?.length > 0 && (
            <div className="bg-[#1D1916] border border-[#302923] rounded-2xl p-5 sm:p-6 shadow-lg">
              <h3 className="font-serif text-lg font-bold text-[#F3EFEA] mb-1">
                Opening Leak Rate (First 10 Moves)
              </h3>
              <p className="text-xs text-[#9E9388] mb-4">
                Calculated directly by Stockfish across your last {telemetryDossier.gamesAnalyzed} games.
              </p>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#302923] text-[#8E8378] font-mono text-[11px]">
                      <th className="py-2 pr-4">Opening</th>
                      <th className="py-2 px-3">Color</th>
                      <th className="py-2 px-3">Record</th>
                      <th className="py-2 px-3">Win %</th>
                      <th className="py-2 pl-3">Avg CP Loss (1–10)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#28221D]">
                    {telemetryDossier.openingLeakRates.map((row, idx) => (
                      <tr key={idx} className="hover:bg-[#241F1B]">
                        <td className="py-2.5 pr-4 font-semibold text-[#F3EFEA]">
                          {row.opening}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[#D8CFC6]">{row.color}</td>
                        <td className="py-2.5 px-3 font-mono text-[#D8CFC6]">{row.winLossDraw}</td>
                        <td className="py-2.5 px-3 font-mono text-[#D8CFC6]">{row.winRatePct}%</td>
                        <td className="py-2.5 pl-3 font-mono">
                          <span
                            className={`px-2 py-0.5 rounded font-semibold ${
                              row.avgCentipawnLossFirst10Moves >= 60
                                ? 'bg-[#331816] text-[#F27D74]'
                                : row.avgCentipawnLossFirst10Moves >= 35
                                ? 'bg-[#332414] text-[#E6A15C]'
                                : 'bg-[#16241B] text-[#6BB584]'
                            }`}
                          >
                            {row.avgCentipawnLossFirst10Moves} cp
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* CLICKABLE STRUCTURED COACHING CARDS */}
          {insightCards.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {insightCards.map((card, idx) => (
                <button
                  key={idx}
                  onClick={() => handleInspectInsightCard(card)}
                  className="text-left bg-[#1D1916] hover:bg-[#25201B] border border-[#302923] hover:border-[#4E8B63] rounded-2xl p-5 shadow-lg transition flex flex-col justify-between gap-4 cursor-pointer group"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-[#28221D] text-[#6BB584] font-semibold">
                        {card.category || 'Blunder'} · {card.opening}
                      </span>
                      <span className="text-xs font-mono font-bold text-[#F27D74] bg-[#331816] px-2 py-0.5 rounded">
                        {card.evalSwing}
                      </span>
                    </div>

                    <h4 className="font-serif text-lg font-bold text-[#F3EFEA] mb-2">
                      {card.title}
                    </h4>

                    <p className="text-[13px] text-[#D8CFC6] leading-6">
                      {card.explanation}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-[#2E2722] flex items-center justify-between text-xs">
                    <div className="font-mono flex items-center gap-3">
                      <span className="text-[#F27D74] font-semibold">
                        Played: {card.badMove}
                      </span>
                      <span className="text-[#6BB584] font-semibold">
                        Best: {card.bestMove}
                      </span>
                    </div>

                    <span className="inline-flex items-center gap-1 font-semibold text-[#E6A15C] group-hover:translate-x-0.5 transition">
                      <span>Inspect on Board</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </button>
              ))}
            </div>
          ) : (
            !loadingLongTerm && (
              <div className="bg-[#1D1916] border border-[#302923] rounded-2xl p-8 text-center text-xs text-[#9E9388]">
                Tap <strong>"Run Stockfish + AI Audit"</strong> above to evaluate your last {Math.min(games.length, auditSampleSize)} games with Stockfish and generate clickable blunder cards with Red &amp; Green board arrows.
              </div>
            )
          )}
        </main>
      )}

      {/* ==================================================================== */}
      {/* MODAL 1: ATTACH CHESS.COM USERNAME & BULK PGN                        */}
      {/* ==================================================================== */}
      {showImportModal && (
        <div className="fixed inset-0 bg-black/75 flex items-center justify-center p-4 z-50">
          <div className="bg-[#1D1916] border border-[#383029] rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-serif text-lg font-bold text-[#F3EFEA]">
                Chess.com Cloud Sync &amp; PGNs
              </h3>
              <button
                onClick={() => setShowImportModal(false)}
                className="text-[#9E9388] hover:text-[#F3EFEA]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mb-5 pb-5 border-b border-[#2E2722]">
              <label className="block text-xs font-bold text-[#F3EFEA] mb-1">
                Attached Chess.com Username (Downloads Full History to Cloud)
              </label>
              <p className="text-[11px] text-[#9E9388] mb-2.5">
                Once attached, all your past games are saved on your Firebase server and newer games are fetched automatically whenever you open the app.
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  placeholder="Enter Chess.com username"
                  className="flex-1 bg-[#141210] border border-[#383029] rounded-xl px-3 py-2 text-xs text-[#F3EFEA]"
                />
                <button
                  onClick={() => syncAllChessComGames(usernameInput, false)}
                  disabled={syncingGames}
                  className="bg-[#4E8B63] hover:bg-[#3F7552] disabled:opacity-50 text-[#F3EFEA] px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  {syncingGames ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>{syncingGames ? 'Syncing…' : 'Sync All'}</span>
                </button>
              </div>
              {syncProgress && (
                <p className="mt-2 text-[11px] font-mono text-[#6BB584]">{syncProgress}</p>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold text-[#F3EFEA] mb-1.5">
                Or Paste Extra PGNs Manually
              </label>
              <textarea
                rows={4}
                value={bulkPgnInput}
                onChange={(e) => setBulkPgnInput(e.target.value)}
                placeholder={'[Event "Live Chess"]\n[White "Player1"]\n[Black "Player2"]\n\n1. e4 e5 2. Nf3 Nc6...'}
                className="w-full bg-[#141210] border border-[#383029] rounded-xl p-3 font-mono text-xs text-[#F3EFEA]"
              />
              <div className="flex justify-between items-center mt-3">
                {games.length > 0 ? (
                  <button
                    onClick={() => {
                      setGames([]);
                      setSelectedGameId('');
                      localStorage.removeItem('ch_games_library');
                      localStorage.removeItem('ch_latest_audit');
                      notify('Local game & audit cache cleared.');
                    }}
                    className="text-[11px] text-[#F27D74] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Reset local cache</span>
                  </button>
                ) : (
                  <span />
                )}
                <button
                  onClick={handleBulkPgnImport}
                  className="bg-[#4E8B63] hover:bg-[#3F7552] text-[#F3EFEA] px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Add PGNs</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL 2: CLOUDFLARE WORKER & GEMINI SETTINGS                         */}
      {/* ==================================================================== */}
      {showSettingsModal && (
        <div className="fixed inset-0 bg-black/75 flex items-center justify-center p-4 z-50">
          <div className="bg-[#1D1916] border border-[#383029] rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-serif text-lg font-bold text-[#F3EFEA]">
                Worker &amp; Gemini Connection
              </h3>
              <button
                onClick={() => setShowSettingsModal(false)}
                className="text-[#9E9388] hover:text-[#F3EFEA]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#F3EFEA] mb-1">
                  Authenticated Cloudflare Worker URL
                </label>
                <input
                  type="text"
                  value={workerEndpoint}
                  onChange={(e) => setWorkerEndpoint(e.target.value)}
                  className="w-full bg-[#141210] border border-[#383029] rounded-lg px-3 py-2 font-mono text-xs text-[#F3EFEA]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#F3EFEA] mb-1">
                  Optional Direct Gemini API Key (Fallback)
                </label>
                <input
                  type="password"
                  value={directGeminiKey}
                  onChange={(e) => setDirectGeminiKey(e.target.value)}
                  placeholder="AIzaSy..."
                  className="w-full bg-[#141210] border border-[#383029] rounded-lg px-3 py-2 font-mono text-xs text-[#F3EFEA]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 mt-5">
              <button
                onClick={() => {
                  setShowSettingsModal(false);
                  notify('Settings saved.');
                }}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#4E8B63] hover:bg-[#3F7552] text-[#F3EFEA] cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
