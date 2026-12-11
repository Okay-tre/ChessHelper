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
} from 'lucide-react';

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

// Your live Cloudflare Worker endpoint (holds your hidden GEMINI_API_KEY)
const DEFAULT_WORKER_URL = 'https://chesshelper-coach.patteri6907.workers.dev';

// ============================================================================
// CHESS ENGINE, FEN GENERATOR & BOARD LOGIC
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
  return `${rows.join('/')} ${isWhiteTurn ? 'w' : 'b'} ${castlingRights || '-'} - 0 ${moveNum}`;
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
                san: `${prefix}${isCap ? 'x' : ''}${coordsToSq(tr, tc)}`,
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

// Create a safe Firestore document ID from any game URL or PGN signature
function makeSafeDocId(rawKey) {
  return btoa(unescape(encodeURIComponent(rawKey)))
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 64);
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

  return {
    id: docId,
    uniqueKey: uniqueUrl,
    endTime: extraMeta.end_time || 0,
    timeClass: extraMeta.time_class || headers.TimeControl || '',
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
  };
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

function evaluatePositionWithStockfish(worker, fen, isWhiteToMove, depth = 10) {
  return new Promise((resolve) => {
    let bestMoveUci = null;
    let scoreCp = 0;
    let mateIn = null;

    const timeout = setTimeout(() => {
      worker.removeEventListener('message', onMsg);
      resolve({ bestMoveUci, evalWhite: scoreCp / 100, mate: mateIn });
    }, 2500);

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
    worker.postMessage('ucinewgame');
    worker.postMessage(`position fen ${fen}`);
    worker.postMessage(`go depth ${depth}`);
  });
}

// ============================================================================
// MAIN APPLICATION COMPONENT
// ============================================================================
export default function App() {
  // Firebase Auth State
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState('');

  // Cloud & Local Sync State
  const [savedChessComUser, setSavedChessComUser] = useState(
    () => localStorage.getItem('ch_chesscom_user') || ''
  );
  const [usernameInput, setUsernameInput] = useState(
    () => localStorage.getItem('ch_chesscom_user') || ''
  );
  const [loadingCloudLibrary, setLoadingCloudLibrary] = useState(false);
  const [cloudStatus, setCloudStatus] = useState('Local');
  const [syncingGames, setSyncingGames] = useState(false);
  const [syncProgress, setSyncProgress] = useState('');

  // Games Library
  const [games, setGames] = useState(() => {
    try {
      const saved = localStorage.getItem('ch_games_library');
      if (saved) {
        const rawList = JSON.parse(saved);
        if (Array.isArray(rawList) && rawList.length > 0) {
          return rawList.map((item, idx) =>
            parseSinglePgn(item.pgn, idx, {
              url: item.uniqueKey,
              end_time: item.endTime,
              time_class: item.timeClass,
            })
          );
        }
      }
    } catch (e) {
      console.warn('Could not restore cached library:', e);
    }
    return [];
  });

  const [selectedGameId, setSelectedGameId] = useState('');
  const [currentPly, setCurrentPly] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [gameFilter, setGameFilter] = useState('');

  // Stockfish Analysis Progress
  const [analyzingProgress, setAnalyzingProgress] = useState(null);

  // Navigation & Modals
  const [activeTab, setActiveTab] = useState('review');
  const [showImportModal, setShowImportModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [bulkPgnInput, setBulkPgnInput] = useState('');

  // Gemini & Worker Configuration
  const [workerEndpoint, setWorkerEndpoint] = useState(
    () => localStorage.getItem('ch_worker_url') || DEFAULT_WORKER_URL
  );
  const [directGeminiKey, setDirectGeminiKey] = useState(
    () => localStorage.getItem('ch_gemini_key') || ''
  );

  // AI Coaching State
  const [moveExplanation, setMoveExplanation] = useState('');
  const [loadingMoveExplain, setLoadingMoveExplain] = useState(false);
  const [longTermReport, setLongTermReport] = useState('');
  const [loadingLongTerm, setLoadingLongTerm] = useState(false);
  const [toast, setToast] = useState('');
  const bootHydrationDone = useRef(false);

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 4000);
  };

  // Persist compact PGN library in localStorage as fast offline cache
  useEffect(() => {
    try {
      const compact = games.slice(0, 400).map((g) => ({
        uniqueKey: g.uniqueKey,
        endTime: g.endTime,
        timeClass: g.timeClass,
        pgn: g.pgn,
      }));
      localStorage.setItem('ch_games_library', JSON.stringify(compact));
    } catch (e) {
      console.warn('Local cache quota reached:', e);
    }
  }, [games]);

  useEffect(() => {
    localStorage.setItem('ch_worker_url', workerEndpoint);
  }, [workerEndpoint]);

  useEffect(() => {
    localStorage.setItem('ch_gemini_key', directGeminiKey);
  }, [directGeminiKey]);

  // Save a batch of games to Firebase Firestore (users/{uid}/games/{docId})
  const saveGamesToFirestore = async (currentUser, gameObjects) => {
    if (!currentUser || gameObjects.length === 0) return;
    try {
      // Firestore writeBatch handles up to 500 writes per batch
      for (let i = 0; i < gameObjects.length; i += 400) {
        const slice = gameObjects.slice(i, i + 400);
        const batch = writeBatch(db);
        for (const g of slice) {
          const ref = doc(db, 'users', currentUser.uid, 'games', g.id);
          batch.set(
            ref,
            {
              uniqueKey: g.uniqueKey,
              endTime: g.endTime || 0,
              timeClass: g.timeClass || '',
              pgn: g.pgn,
            },
            { merge: true }
          );
        }
        await batch.commit();
      }
      setCloudStatus('Firestore Synced');
    } catch (err) {
      console.warn('Firestore save warning (check Firestore rules):', err);
      setCloudStatus('Local Only (Enable Firestore Rules)');
    }
  };

  // Load saved profile + ALL saved games from Firestore when user signs in
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      setAuthLoading(false);

      if (currentUser && !bootHydrationDone.current) {
        bootHydrationDone.current = true;
        setLoadingCloudLibrary(true);
        try {
          // 1. Fetch user profile (saved Chess.com username)
          const profileRef = doc(db, 'users', currentUser.uid);
          const profileSnap = await getDoc(profileRef);
          let resolvedUsername = savedChessComUser;

          if (profileSnap.exists()) {
            const pData = profileSnap.data();
            if (pData.chessComUsername) {
              resolvedUsername = pData.chessComUsername;
              setSavedChessComUser(resolvedUsername);
              setUsernameInput(resolvedUsername);
              localStorage.setItem('ch_chesscom_user', resolvedUsername);
            }
          }

          // 2. Fetch ALL games stored on the Firebase Firestore server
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
                })
              );
            }
          });

          let mergedGames = [...games];
          if (cloudGames.length > 0) {
            const byKey = new Map();
            [...cloudGames, ...mergedGames].forEach((g) => byKey.set(g.uniqueKey, g));
            mergedGames = Array.from(byKey.values()).sort(
              (a, b) => (b.endTime || 0) - (a.endTime || 0)
            );
            setGames(mergedGames);
            setCloudStatus('Firestore Synced');
          }

          // 3. Auto-check Chess.com for any brand-new games played since last visit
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

  // Select first game automatically when games load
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
        g.date.includes(q) ||
        g.result.includes(q)
    );
  }, [games, gameFilter]);

  const activeGame = useMemo(
    () => games.find((g) => g.id === selectedGameId) || games[0] || null,
    [games, selectedGameId]
  );

  // Auto-flip board so user is always at the bottom
  useEffect(() => {
    if (activeGame && savedChessComUser) {
      const isBlack =
        activeGame.black.toLowerCase() === savedChessComUser.toLowerCase();
      setFlipped(isBlack);
    }
  }, [activeGame?.id, savedChessComUser]);

  const currentFrame = useMemo(() => {
    if (!activeGame) return null;
    const safePly = Math.min(Math.max(0, currentPly), activeGame.frames.length - 1);
    return activeGame.frames[safePly];
  }, [activeGame, currentPly]);

  // Keyboard Arrow Navigation
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (showImportModal || showSettingsModal || !activeGame) return;
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if (e.key === 'ArrowRight') {
        setCurrentPly((p) => Math.min(activeGame.frames.length - 1, p + 1));
      } else if (e.key === 'ArrowLeft') {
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
  // FULL CHESS.COM ARCHIVE DOWNLOAD + FIRESTORE PERSISTENCE
  // ==========================================================================
  const syncAllChessComGames = async (
    targetUsername,
    isSilentBackground = false,
    overrideUser = null,
    overrideExistingGames = null
  ) => {
    const cleanUser = (targetUsername || usernameInput).trim().toLowerCase();
    const activeAuthUser = overrideUser || user;
    const baseLibrary = overrideExistingGames || games;

    if (!cleanUser) {
      notify('Enter your Chess.com username first.');
      return;
    }

    setSyncingGames(true);
    setSyncProgress('Fetching Chess.com monthly archives…');

    try {
      const archivesRes = await fetch(
        `https://api.chess.com/pub/player/${cleanUser}/games/archives`
      );
      if (!archivesRes.ok) throw new Error(`Chess.com user "${cleanUser}" not found.`);

      const archivesData = await archivesRes.json();
      const archiveUrls = (archivesData.archives || []).slice().reverse();
      if (archiveUrls.length === 0) throw new Error('No games found on Chess.com.');

      setSavedChessComUser(cleanUser);
      setUsernameInput(cleanUser);
      localStorage.setItem('ch_chesscom_user', cleanUser);

      if (activeAuthUser) {
        setDoc(
          doc(db, 'users', activeAuthUser.uid),
          { chessComUsername: cleanUser, updatedAt: new Date().toISOString() },
          { merge: true }
        ).catch(() => {});
      }

      const existingKeys = new Set(baseLibrary.map((g) => g.uniqueKey));
      const newlyFetched = [];
      let hitAlreadySyncedMonth = false;

      for (let i = 0; i < archiveUrls.length; i++) {
        const url = archiveUrls[i];
        const monthLabel = url.split('/').slice(-2).join('/');
        setSyncProgress(`Archive ${monthLabel} (${i + 1}/${archiveUrls.length})…`);

        const monthRes = await fetch(url);
        if (!monthRes.ok) continue;
        const monthData = await monthRes.json();
        const monthGames = (monthData.games || []).slice().reverse();

        let newInThisMonth = 0;
        for (const g of monthGames) {
          if (!g.pgn) continue;
          if (existingKeys.has(g.url)) {
            if (isSilentBackground && existingKeys.size > 0) {
              hitAlreadySyncedMonth = true;
            }
            continue;
          }
          existingKeys.add(g.url);
          newlyFetched.push(
            parseSinglePgn(g.pgn, newlyFetched.length, {
              url: g.url,
              end_time: g.end_time,
              time_class: g.time_class,
            })
          );
          newInThisMonth++;
        }

        if (hitAlreadySyncedMonth && newInThisMonth === 0) {
          break;
        }
      }

      if (newlyFetched.length > 0) {
        const combined = [...newlyFetched, ...baseLibrary].sort(
          (a, b) => (b.endTime || 0) - (a.endTime || 0)
        );
        setGames(combined);
        if (!selectedGameId && combined.length > 0) {
          setSelectedGameId(combined[0].id);
        }

        // Persist newly downloaded games to Firebase Firestore server!
        if (activeAuthUser) {
          setSyncProgress(`Saving ${newlyFetched.length} games to Firebase…`);
          await saveGamesToFirestore(activeAuthUser, newlyFetched);
        }

        notify(`Synced ${newlyFetched.length} new game(s) (${combined.length} total)!`);
      } else {
        // Ensure existing local games are backed up to Firestore too
        if (activeAuthUser && baseLibrary.length > 0 && !isSilentBackground) {
          await saveGamesToFirestore(activeAuthUser, baseLibrary);
        }
        if (!isSilentBackground) {
          notify(`All ${baseLibrary.length} games are up to date.`);
        }
      }

      setShowImportModal(false);
    } catch (err) {
      if (!isSilentBackground) {
        notify(err.message || 'Failed to sync Chess.com games.');
      }
    } finally {
      setSyncingGames(false);
      setSyncProgress('');
    }
  };

  // ==========================================================================
  // STOCKFISH REAL ENGINE ANALYSIS
  // ==========================================================================
  const analyzeActiveGameWithStockfish = async () => {
    if (!activeGame || analyzingProgress) return;
    const totalFrames = activeGame.frames.length;
    setAnalyzingProgress({ current: 0, total: totalFrames - 1 });

    const sfWorker = await createStockfishWorker();
    const updatedFrames = [...activeGame.frames];
    let blunders = 0;
    let mistakes = 0;

    try {
      for (let idx = 0; idx < totalFrames; idx++) {
        const frame = updatedFrames[idx];
        const isWhiteToMove = idx % 2 === 0;

        if (sfWorker) {
          const res = await evaluatePositionWithStockfish(sfWorker, frame.fen, isWhiteToMove, 10);
          frame.eval = res.evalWhite;
          frame.mate = res.mate;
          if (res.bestMoveUci && res.bestMoveUci.length >= 4) {
            frame.engineBestUci = res.bestMoveUci;
          }
        }
        if (idx > 0) {
          setAnalyzingProgress({ current: idx, total: totalFrames - 1 });
        }
      }

      for (let idx = 1; idx < totalFrames; idx++) {
        const prevFrame = updatedFrames[idx - 1];
        const currFrame = updatedFrames[idx];
        const isWhiteMove = currFrame.turn === 'w';

        const evalDelta = isWhiteMove
          ? currFrame.eval - prevFrame.eval
          : prevFrame.eval - currFrame.eval;

        let tag = 'good';
        if (evalDelta <= -2.2) {
          tag = 'blunder';
          blunders++;
        } else if (evalDelta <= -1.0) {
          tag = 'mistake';
          mistakes++;
        } else if (evalDelta >= 0.7) {
          tag = 'great';
        }

        let bestMove = null;
        if (tag === 'blunder' || tag === 'mistake') {
          if (prevFrame.engineBestUci) {
            const from = prevFrame.engineBestUci.slice(0, 2);
            const to = prevFrame.engineBestUci.slice(2, 4);
            bestMove = { from, to, san: `${from}→${to}` };
          } else {
            bestMove = findSuggestedBestMoveHeuristic(prevFrame.board, isWhiteMove);
          }
        }

        updatedFrames[idx] = { ...currFrame, tag, bestMove };
      }

      setGames((prev) =>
        prev.map((g) =>
          g.id === activeGame.id
            ? {
                ...g,
                frames: updatedFrames,
                analyzed: true,
                engineUsed: sfWorker ? 'Stockfish 10 WASM' : 'Tactical Heuristic',
                blunders,
                mistakes,
              }
            : g
        )
      );

      notify(
        `${sfWorker ? 'Stockfish' : 'Engine'} scan finished: ${blunders} blunder(s), ${mistakes} mistake(s).`
      );
    } finally {
      if (sfWorker) sfWorker.terminate();
      setAnalyzingProgress(null);
    }
  };

  // ==========================================================================
  // GEMINI COACH CALLER (Authenticated Cloudflare Worker + Direct Fallback)
  // ==========================================================================
  const callCoachAI = async (prompt) => {
    if (workerEndpoint.trim()) {
      // Always force-refresh the Firebase ID token so it never expires
      const idToken = user ? await user.getIdToken(true) : '';
      const res = await fetch(workerEndpoint.trim(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
        },
        body: JSON.stringify({ prompt }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Worker returned HTTP ${res.status}`);
      }
      return data.reply;
    }

    if (directGeminiKey.trim()) {
      const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${directGeminiKey.trim()}`;
      const res = await fetch(apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          systemInstruction: {
            parts: [
              {
                text: 'You are a visual-focused Chess Grandmaster coach. Keep explanations concise, structured with bullet points, and highlight concrete squares, diagonals, tactical motifs, and piece interactions.',
              },
            ],
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error?.message || 'Direct Gemini API call failed.');
      }
      return data?.candidates?.[0]?.content?.parts?.[0]?.text || 'No response generated.';
    }

    throw new Error('No Cloudflare Worker URL or Gemini API Key configured.');
  };

  const handleExplainCurrentMove = async () => {
    if (!activeGame || !currentFrame) return;
    setLoadingMoveExplain(true);
    setMoveExplanation('');
    try {
      const moveHistory = activeGame.frames
        .slice(1, currentPly + 1)
        .map((f, i) => (i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ${f.san}` : f.san))
        .join(' ');

      const bestHint = currentFrame.bestMove
        ? `Stockfish recommends ${currentFrame.bestMove.san} instead.`
        : '';

      const evalDisplay =
        currentFrame.mate !== null
          ? `Mate in ${Math.abs(currentFrame.mate)}`
          : `${currentFrame.eval > 0 ? '+' : ''}${currentFrame.eval}`;

      const prompt = `Analyze this chess position for a visual learner:
- White: ${activeGame.white} (${activeGame.whiteElo || '?'}) vs Black: ${activeGame.black} (${activeGame.blackElo || '?'})
- FEN: ${currentFrame.fen}
- Moves played up to this point: ${moveHistory || 'Starting position'}
- Last move played: ${currentFrame.san} (Stockfish Eval: ${evalDisplay})
- ${bestHint}

Please explain in 3–4 crisp bullet points:
1. Why the last move (${currentFrame.san}) helps or hurts the position.
2. Key squares, diagonals, or tactical motifs on the board right now.
3. The concrete plan or best continuation from here.`;

      const reply = await callCoachAI(prompt);
      setMoveExplanation(reply);
    } catch (err) {
      setMoveExplanation(`Coach connection error: ${err.message}`);
    } finally {
      setLoadingMoveExplain(false);
    }
  };

  const handleGenerateLongTermInsights = async () => {
    if (games.length === 0) return;
    setLoadingLongTerm(true);
    setLongTermReport('');
    try {
      const sampleCount = Math.min(games.length, 30);
      const summaries = games
        .slice(0, sampleCount)
        .map((g, i) => {
          const openingMoves = g.frames
            .slice(1, 15)
            .map((f) => f.san)
            .join(' ');
          return `Game ${i + 1} (${g.date}, ${g.timeClass}): ${g.white} vs ${g.black} | Result: ${g.result} | Opening: ${openingMoves}`;
        })
        .join('\n');

      const prompt = `You are reviewing the ${sampleCount} most recent games (out of ${games.length} total saved) for player "${savedChessComUser || activeGame?.white || 'the student'}".
Here are the game summaries and opening sequences:
${summaries}

Provide a structured, honest long-term coaching report with:
1. **Opening Repertoire & Early Tendencies** (what structures they reach as White vs Black and where trouble starts)
2. **Recurring Tactical & Positional Blind Spots** (concrete patterns across these games)
3. **3-Step Focused Training Plan** (actionable habits to practice this week)`;

      const reply = await callCoachAI(prompt);
      setLongTermReport(reply);
    } catch (err) {
      setLongTermReport(`Error generating long-term report: ${err.message}`);
    } finally {
      setLoadingLongTerm(false);
    }
  };

  const handleBulkPgnImport = async () => {
    if (!bulkPgnInput.trim()) return;
    const parsed = parseBulkPgns(bulkPgnInput);
    setGames((prev) => [...parsed, ...prev]);
    setSelectedGameId(parsed[0].id);
    setCurrentPly(0);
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
      <div className="min-h-screen bg-[#F5F2EB] flex items-center justify-center text-[#1F1E1B]">
        <div className="flex items-center gap-3 font-serif text-lg">
          <Loader2 className="w-5 h-5 animate-spin text-[#2C3E2D]" />
          <span>Opening ChessHelper study room…</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#F5F2EB] text-[#1F1E1B] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#FAF8F4] border border-[#D8D1C3] rounded-2xl p-8 shadow-sm">
          <div className="flex items-center gap-2.5 text-[#2C3E2D] mb-4">
            <ShieldCheck className="w-6 h-6" />
            <span className="text-xs font-mono uppercase tracking-wider font-semibold">
              Private Study Room
            </span>
          </div>
          <h1 className="font-serif text-3xl font-bold text-[#1F1E1B] mb-2">
            ChessHelper
          </h1>
          <p className="text-sm text-[#5C584F] leading-relaxed mb-6">
            Sign in with your authorized Google account to load your cloud game archive, run Stockfish analysis, and unlock your private Gemini coach.
          </p>

          {authError && (
            <div className="mb-4 p-3 rounded-lg bg-[#FBEAE8] border border-[#E0B4AF] text-xs text-[#8A2C22]">
              {authError}
            </div>
          )}

          <button
            onClick={handleGoogleSignIn}
            className="w-full flex items-center justify-center gap-2.5 bg-[#2C3E2D] hover:bg-[#223123] text-[#FAF8F4] font-medium text-sm py-3 px-4 rounded-xl transition cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            <span>Sign in with Google</span>
          </button>
        </div>
      </div>
    );
  }

  // ==========================================================================
  // BOARD COORDINATE & SVG ARROW HELPERS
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

  const bestArrowStart = currentFrame?.bestMove ? getSquareCenterPct(currentFrame.bestMove.from) : null;
  const bestArrowEnd = currentFrame?.bestMove ? getSquareCenterPct(currentFrame.bestMove.to) : null;

  return (
    <div className="min-h-screen bg-[#F5F2EB] text-[#1F1E1B] flex flex-col">
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-[#2C3E2D] text-[#FAF8F4] text-xs font-medium px-4 py-2.5 rounded-xl shadow-lg">
          {toast}
        </div>
      )}

      {/* ==================================================================== */}
      {/* TOP EDITORIAL HEADER                                                 */}
      {/* ==================================================================== */}
      <header className="bg-[#FAF8F4] border-b border-[#D8D1C3] px-5 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-6">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-serif text-xl font-bold tracking-tight text-[#1F1E1B]">
                ChessHelper
              </h1>
              <span className="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded-full bg-[#EFECE4] border border-[#D8D1C3] text-[#2C3E2D]">
                <Cloud className="w-2.5 h-2.5" />
                {loadingCloudLibrary ? 'Loading Cloud…' : cloudStatus}
              </span>
            </div>
            <p className="text-[11px] text-[#6B675E]">
              {savedChessComUser
                ? `Linked: ${savedChessComUser} · ${games.length} games saved`
                : 'Attach your Chess.com username once to save all games'}
            </p>
          </div>

          <nav className="flex items-center bg-[#EFECE4] p-1 rounded-xl border border-[#DFD8C8]">
            <button
              onClick={() => setActiveTab('review')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                activeTab === 'review'
                  ? 'bg-[#FAF8F4] text-[#2C3E2D] shadow-xs'
                  : 'text-[#6B675E] hover:text-[#1F1E1B]'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Move-by-Move Review</span>
            </button>
            <button
              onClick={() => setActiveTab('insights')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                activeTab === 'insights'
                  ? 'bg-[#FAF8F4] text-[#2C3E2D] shadow-xs'
                  : 'text-[#6B675E] hover:text-[#1F1E1B]'
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              <span>Long-Term Insights ({games.length})</span>
            </button>
          </nav>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-2">
          {savedChessComUser && (
            <button
              onClick={() => syncAllChessComGames(savedChessComUser, false)}
              disabled={syncingGames}
              className="flex items-center gap-1.5 bg-[#2C3E2D] hover:bg-[#223123] disabled:opacity-60 text-[#FAF8F4] px-3.5 py-2 rounded-xl text-xs font-semibold transition cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingGames ? 'animate-spin' : ''}`} />
              <span>{syncingGames ? syncProgress || 'Syncing…' : 'Sync New Games'}</span>
            </button>
          )}

          <button
            onClick={() => setShowImportModal(true)}
            className="flex items-center gap-1.5 bg-[#EFECE4] hover:bg-[#E4DFD3] text-[#1F1E1B] border border-[#D8D1C3] px-3 py-2 rounded-xl text-xs font-semibold transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{savedChessComUser ? 'Chess.com / PGN' : 'Connect Chess.com'}</span>
          </button>

          <button
            onClick={() => setShowSettingsModal(true)}
            className="flex items-center gap-1.5 bg-[#EFECE4] hover:bg-[#E4DFD3] text-[#1F1E1B] border border-[#D8D1C3] px-3 py-2 rounded-xl text-xs font-medium transition cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>Worker</span>
          </button>

          <button
            onClick={handleSignOut}
            title={`Signed in as ${user.email}`}
            className="flex items-center gap-1.5 bg-[#FAF8F4] hover:bg-[#EFECE4] text-[#6B675E] border border-[#D8D1C3] px-3 py-2 rounded-xl text-xs font-medium transition cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* ==================================================================== */}
      {/* ONBOARDING BANNER IF NO GAMES SAVED YET                              */}
      {/* ==================================================================== */}
      {games.length === 0 && !loadingCloudLibrary && (
        <div className="max-w-xl mx-auto my-12 bg-[#FAF8F4] border border-[#D8D1C3] rounded-2xl p-8 text-center shadow-xs">
          <h2 className="font-serif text-2xl font-bold text-[#1F1E1B] mb-2">
            Connect Your Chess.com Account
          </h2>
          <p className="text-xs text-[#5C584F] leading-relaxed mb-5">
            Enter your Chess.com username once to download your entire game history to your Firebase cloud database. Every refresh will load your saved games automatically.
          </p>
          <div className="flex gap-2 max-w-md mx-auto">
            <input
              type="text"
              value={usernameInput}
              onChange={(e) => setUsernameInput(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && syncAllChessComGames(usernameInput, false)}
              placeholder="Your Chess.com username"
              className="flex-1 bg-[#F5F2EB] border border-[#D8D1C3] rounded-xl px-3.5 py-2.5 text-xs text-[#1F1E1B]"
            />
            <button
              onClick={() => syncAllChessComGames(usernameInput, false)}
              disabled={syncingGames}
              className="bg-[#2C3E2D] hover:bg-[#223123] disabled:opacity-50 text-[#FAF8F4] px-5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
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
            <p className="mt-3 text-[11px] font-mono text-[#2C3E2D]">{syncProgress}</p>
          )}
        </div>
      )}

      {/* ==================================================================== */}
      {/* VIEW 1: MOVE-BY-MOVE BOARD & STOCKFISH + GEMINI COACH                */}
      {/* ==================================================================== */}
      {games.length > 0 && activeTab === 'review' && (
        <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* LEFT COLUMN: FULL SAVED GAMES LIBRARY (3 cols) */}
          <aside className="lg:col-span-3 bg-[#FAF8F4] border border-[#D8D1C3] rounded-2xl p-4 flex flex-col max-h-[82vh]">
            <div className="flex items-center justify-between mb-2">
              <h2 className="font-serif font-bold text-sm text-[#1F1E1B]">
                All Games ({games.length})
              </h2>
              <button
                onClick={() => syncAllChessComGames(savedChessComUser, false)}
                disabled={syncingGames}
                className="text-[11px] text-[#2C3E2D] hover:underline flex items-center gap-1 cursor-pointer"
                title="Check for newer games"
              >
                <RefreshCw className={`w-3 h-3 ${syncingGames ? 'animate-spin' : ''}`} />
                <span>Update</span>
              </button>
            </div>

            <input
              type="text"
              value={gameFilter}
              onChange={(e) => setGameFilter(e.target.value)}
              placeholder="Filter opponent, date, 1-0…"
              className="w-full mb-2.5 bg-[#F5F2EB] border border-[#DFD8C8] rounded-lg px-2.5 py-1.5 text-xs text-[#1F1E1B]"
            />

            <div className="space-y-2 overflow-y-auto pr-1 flex-1">
              {filteredGames.map((g) => {
                const isSelected = g.id === activeGame?.id;
                return (
                  <button
                    key={g.id}
                    onClick={() => {
                      setSelectedGameId(g.id);
                      setCurrentPly(0);
                      setMoveExplanation('');
                    }}
                    className={`w-full text-left p-3 rounded-xl border transition cursor-pointer ${
                      isSelected
                        ? 'bg-[#EFECE4] border-[#2C3E2D]'
                        : 'bg-[#FAF8F4] border-[#E5DFD2] hover:bg-[#F5F2EB]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-[#1F1E1B] mb-1">
                      <span className="truncate">{g.white}</span>
                      <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[#E4DFD3]">
                        {g.result}
                      </span>
                    </div>
                    <div className="text-xs text-[#5C584F] truncate mb-1.5">
                      vs. {g.black}
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-[#7A756B] font-mono">
                      <span>{g.date}</span>
                      {g.analyzed ? (
                        <span className="text-[#2C3E2D] font-semibold">
                          {g.blunders}B · {g.mistakes}M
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

          {/* CENTER COLUMN: INTERACTIVE CHESSBOARD & STOCKFISH CONTROLS (5 cols) */}
          <section className="lg:col-span-5 flex flex-col items-center">
            <div className="w-full max-w-[460px] flex items-center justify-between px-2 py-1.5 text-xs font-semibold text-[#1F1E1B]">
              <span>
                {flipped ? activeGame?.white : activeGame?.black}{' '}
                <span className="text-[#7A756B] font-mono font-normal">
                  ({flipped ? activeGame?.whiteElo || '—' : activeGame?.blackElo || '—'})
                </span>
              </span>
              <span className="font-mono text-xs px-2 py-0.5 rounded bg-[#FAF8F4] border border-[#D8D1C3]">
                {currentFrame?.mate !== null
                  ? `M${Math.abs(currentFrame.mate)}`
                  : `Eval: ${currentFrame?.eval > 0 ? `+${currentFrame.eval}` : currentFrame?.eval}`}
              </span>
            </div>

            {/* Classic Tournament Board */}
            <div className="relative w-full max-w-[460px] aspect-square rounded-xl overflow-hidden border-4 border-[#4A3B2C] shadow-md select-none">
              <div className="grid grid-cols-8 grid-rows-8 w-full h-full">
                {ranks.map((r, rIdx) =>
                  files.map((c, cIdx) => {
                    const isDark = (r + c) % 2 === 1;
                    const sqName = coordsToSq(r, c);
                    const piece = currentFrame?.board[r][c] || '';
                    const isLastMove =
                      currentFrame?.from === sqName || currentFrame?.to === sqName;

                    return (
                      <div
                        key={sqName}
                        className={`relative flex items-center justify-center ${
                          isDark ? 'bg-[#739552]' : 'bg-[#EBECD0]'
                        }`}
                      >
                        {isLastMove && (
                          <div className="absolute inset-0 bg-[#F5F682]/55 pointer-events-none" />
                        )}

                        {cIdx === 0 && (
                          <span
                            className={`absolute top-0.5 left-1 text-[10px] font-mono font-bold ${
                              isDark ? 'text-[#EBECD0]' : 'text-[#739552]'
                            }`}
                          >
                            {8 - r}
                          </span>
                        )}

                        {rIdx === 7 && (
                          <span
                            className={`absolute bottom-0.5 right-1 text-[10px] font-mono font-bold ${
                              isDark ? 'text-[#EBECD0]' : 'text-[#739552]'
                            }`}
                          >
                            {String.fromCharCode(97 + c)}
                          </span>
                        )}

                        {piece && (
                          <span
                            className={`relative z-10 text-4xl sm:text-[44px] leading-none drop-shadow-xs ${
                              isWhitePiece(piece)
                                ? 'text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.75)]'
                                : 'text-[#1C1B18]'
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

              {/* SVG Overlay for Stockfish Best-Move Arrow */}
              {bestArrowStart && bestArrowEnd && (
                <svg
                  viewBox="0 0 100 100"
                  className="absolute inset-0 w-full h-full pointer-events-none z-20"
                >
                  <defs>
                    <marker
                      id="bestArrowHead"
                      markerWidth="4"
                      markerHeight="4"
                      refX="2.5"
                      refY="2"
                      orient="auto"
                    >
                      <polygon points="0 0, 4 2, 0 4" fill="#1B5E20" opacity="0.92" />
                    </marker>
                  </defs>
                  <line
                    x1={bestArrowStart.x}
                    y1={bestArrowStart.y}
                    x2={bestArrowEnd.x}
                    y2={bestArrowEnd.y}
                    stroke="#1B5E20"
                    strokeWidth="1.9"
                    strokeOpacity="0.9"
                    markerEnd="url(#bestArrowHead)"
                  />
                </svg>
              )}
            </div>

            <div className="w-full max-w-[460px] flex items-center justify-between px-2 py-1.5 text-xs font-semibold text-[#1F1E1B]">
              <span>
                {flipped ? activeGame?.black : activeGame?.white}{' '}
                <span className="text-[#7A756B] font-mono font-normal">
                  ({flipped ? activeGame?.blackElo || '—' : activeGame?.whiteElo || '—'})
                </span>
              </span>
              <button
                onClick={() => setFlipped((f) => !f)}
                className="text-[11px] text-[#5C584F] hover:text-[#1F1E1B] underline cursor-pointer"
              >
                Flip board
              </button>
            </div>

            {/* Playback & Stockfish Scan Toolbar */}
            <div className="w-full max-w-[460px] mt-2 bg-[#FAF8F4] border border-[#D8D1C3] rounded-xl p-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <button
                  onClick={() => setCurrentPly(0)}
                  className="p-2 rounded-lg hover:bg-[#EFECE4] text-[#1F1E1B]"
                  title="Start of game"
                >
                  <SkipBack className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setCurrentPly((p) => Math.max(0, p - 1))}
                  className="p-2 rounded-lg hover:bg-[#EFECE4] text-[#1F1E1B]"
                  title="Previous move"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="font-mono text-xs px-2 text-[#5C584F]">
                  {currentPly} / {(activeGame?.frames.length || 1) - 1}
                </span>
                <button
                  onClick={() =>
                    setCurrentPly((p) =>
                      Math.min((activeGame?.frames.length || 1) - 1, p + 1)
                    )
                  }
                  className="p-2 rounded-lg hover:bg-[#EFECE4] text-[#1F1E1B]"
                  title="Next move"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setCurrentPly((activeGame?.frames.length || 1) - 1)}
                  className="p-2 rounded-lg hover:bg-[#EFECE4] text-[#1F1E1B]"
                  title="End of game"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
              </div>

              <button
                onClick={analyzeActiveGameWithStockfish}
                disabled={!!analyzingProgress}
                className="bg-[#2C3E2D] hover:bg-[#223123] disabled:opacity-60 text-[#FAF8F4] text-xs font-semibold px-3.5 py-2 rounded-lg flex items-center gap-1.5 transition cursor-pointer"
              >
                <Cpu className={`w-3.5 h-3.5 ${analyzingProgress ? 'animate-spin' : ''}`} />
                <span>
                  {analyzingProgress
                    ? `Stockfish ${analyzingProgress.current}/${analyzingProgress.total}`
                    : 'Stockfish Scan'}
                </span>
              </button>
            </div>
          </section>

          {/* RIGHT COLUMN: MOVE SHEET & GEMINI VISUAL COACH (4 cols) */}
          <section className="lg:col-span-4 flex flex-col gap-4 max-h-[82vh]">
            <div className="bg-[#FAF8F4] border border-[#D8D1C3] rounded-2xl p-4 flex-1 overflow-y-auto min-h-[200px]">
              <div className="flex items-center justify-between mb-2.5">
                <h3 className="font-serif font-bold text-sm text-[#1F1E1B]">
                  Move Sheet
                </h3>
                {activeGame?.engineUsed && (
                  <span className="text-[10px] font-mono text-[#2C3E2D] bg-[#EBF3EB] px-2 py-0.5 rounded">
                    {activeGame.engineUsed}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-1 font-mono text-xs">
                {activeGame?.frames.slice(1).map((frame, idx) => {
                  const moveNum = Math.floor(idx / 2) + 1;
                  const isWhite = idx % 2 === 0;
                  const isActive = frame.ply === currentPly;

                  return (
                    <button
                      key={frame.ply}
                      onClick={() => {
                        setCurrentPly(frame.ply);
                        setMoveExplanation('');
                      }}
                      className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-left transition cursor-pointer ${
                        isActive
                          ? 'bg-[#2C3E2D] text-[#FAF8F4] font-semibold'
                          : 'hover:bg-[#EFECE4] text-[#1F1E1B]'
                      }`}
                    >
                      <span>
                        <span className="opacity-60 mr-1.5">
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
                        <span className="text-[10px] px-1.5 rounded bg-[#EF6C00] text-white">
                          ?
                        </span>
                      )}
                      {frame.tag === 'great' && (
                        <span className="text-[10px] px-1.5 rounded bg-[#2E7D32] text-white">
                          !
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Gemini Coach Panel */}
            <div className="bg-[#FAF8F4] border border-[#D8D1C3] rounded-2xl p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-[#2C3E2D]">
                  <Sparkles className="w-4 h-4" />
                  <h3 className="font-serif font-bold text-sm">Coach Breakdown</h3>
                </div>
                <button
                  onClick={handleExplainCurrentMove}
                  disabled={loadingMoveExplain}
                  className="bg-[#2C3E2D] hover:bg-[#223123] disabled:opacity-50 text-[#FAF8F4] text-xs font-semibold px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition cursor-pointer"
                >
                  {loadingMoveExplain ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Thinking…</span>
                    </>
                  ) : (
                    <span>Explain Position</span>
                  )}
                </button>
              </div>

              {currentFrame?.bestMove && (
                <div className="p-2.5 rounded-xl bg-[#EBF3EB] border border-[#C3D9C4] text-xs text-[#1E3A20]">
                  <strong>Stockfish Best Move:</strong>{' '}
                  <span className="font-mono font-bold">{currentFrame.bestMove.san}</span> (green arrow on board)
                </div>
              )}

              <div className="text-xs text-[#2C2A25] leading-relaxed whitespace-pre-wrap max-h-56 overflow-y-auto bg-[#F5F2EB] p-3 rounded-xl border border-[#E5DFD2]">
                {moveExplanation ||
                  'Run "Stockfish Scan" to flag blunders and draw best-move arrows, or click "Explain Position" on any move for Gemini coaching.'}
              </div>
            </div>
          </section>
        </main>
      )}

      {/* ==================================================================== */}
      {/* VIEW 2: LONG-TERM MULTI-GAME INSIGHTS                              */}
      {/* ==================================================================== */}
      {games.length > 0 && activeTab === 'insights' && (
        <main className="flex-1 max-w-4xl w-full mx-auto p-6">
          <div className="bg-[#FAF8F4] border border-[#D8D1C3] rounded-2xl p-6 sm:p-8 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#E5DFD2]">
              <div>
                <h2 className="font-serif text-2xl font-bold text-[#1F1E1B]">
                  Long-Term Pattern Scan
                </h2>
                <p className="text-xs text-[#5C584F] mt-1">
                  Scans your saved cloud library ({games.length} total games for{' '}
                  <strong>{savedChessComUser || 'your account'}</strong>) to spot recurring opening habits and tactical blind spots.
                </p>
              </div>

              <button
                onClick={handleGenerateLongTermInsights}
                disabled={loadingLongTerm || games.length === 0}
                className="bg-[#2C3E2D] hover:bg-[#223123] disabled:opacity-50 text-[#FAF8F4] text-xs font-semibold px-4 py-2.5 rounded-xl flex items-center gap-2 transition cursor-pointer"
              >
                {loadingLongTerm ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Scanning Games…</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Run Long-Term Scan</span>
                  </>
                )}
              </button>
            </div>

            <div className="mt-6 text-sm text-[#1F1E1B] leading-relaxed whitespace-pre-wrap bg-[#F5F2EB] p-5 rounded-xl border border-[#E5DFD2] min-h-[260px]">
              {longTermReport ||
                'Click "Run Long-Term Scan" to have Gemini analyze your downloaded Chess.com games for recurring opening tendencies and tactical blind spots.'}
            </div>
          </div>
        </main>
      )}

      {/* ==================================================================== */}
      {/* MODAL 1: ATTACH CHESS.COM USERNAME (FULL ARCHIVE SYNC) & BULK PGN    */}
      {/* ==================================================================== */}
      {showImportModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-[#FAF8F4] border border-[#D8D1C3] rounded-2xl max-w-lg w-full p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-serif text-lg font-bold text-[#1F1E1B]">
                Chess.com Cloud Sync &amp; PGNs
              </h3>
              <button
                onClick={() => setShowImportModal(false)}
                className="text-[#6B675E] hover:text-[#1F1E1B]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Chess.com Full Archive Sync */}
            <div className="mb-5 pb-5 border-b border-[#E5DFD2]">
              <label className="block text-xs font-bold text-[#1F1E1B] mb-1">
                Attached Chess.com Username (Downloads Full History to Cloud)
              </label>
              <p className="text-[11px] text-[#6B675E] mb-2.5">
                Once attached, all your past games are saved on your Firebase server and newer games are fetched automatically whenever you open the app.
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  placeholder="Enter Chess.com username"
                  className="flex-1 bg-[#F5F2EB] border border-[#D8D1C3] rounded-xl px-3 py-2 text-xs text-[#1F1E1B]"
                />
                <button
                  onClick={() => syncAllChessComGames(usernameInput, false)}
                  disabled={syncingGames}
                  className="bg-[#2C3E2D] hover:bg-[#223123] disabled:opacity-50 text-[#FAF8F4] px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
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
                <p className="mt-2 text-[11px] font-mono text-[#2C3E2D]">{syncProgress}</p>
              )}
            </div>

            {/* Optional Bulk PGN Paste */}
            <div>
              <label className="block text-xs font-bold text-[#1F1E1B] mb-1.5">
                Or Paste Extra PGNs Manually
              </label>
              <textarea
                rows={4}
                value={bulkPgnInput}
                onChange={(e) => setBulkPgnInput(e.target.value)}
                placeholder={'[Event "Live Chess"]\n[White "Player1"]\n[Black "Player2"]\n\n1. e4 e5 2. Nf3 Nc6...'}
                className="w-full bg-[#F5F2EB] border border-[#D8D1C3] rounded-xl p-3 font-mono text-xs text-[#1F1E1B]"
              />
              <div className="flex justify-between items-center mt-3">
                {games.length > 0 ? (
                  <button
                    onClick={() => {
                      setGames([]);
                      setSelectedGameId('');
                      localStorage.removeItem('ch_games_library');
                      notify('Local game cache cleared.');
                    }}
                    className="text-[11px] text-[#8A2C22] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Reset local cache</span>
                  </button>
                ) : (
                  <span />
                )}
                <button
                  onClick={handleBulkPgnImport}
                  className="bg-[#2C3E2D] hover:bg-[#223123] text-[#FAF8F4] px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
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
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-[#FAF8F4] border border-[#D8D1C3] rounded-2xl max-w-lg w-full p-6 shadow-xl">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-serif text-lg font-bold text-[#1F1E1B]">
                Worker &amp; Gemini Connection
              </h3>
              <button
                onClick={() => setShowSettingsModal(false)}
                className="text-[#6B675E] hover:text-[#1F1E1B]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#1F1E1B] mb-1">
                  Authenticated Cloudflare Worker URL
                </label>
                <input
                  type="text"
                  value={workerEndpoint}
                  onChange={(e) => setWorkerEndpoint(e.target.value)}
                  className="w-full bg-[#F5F2EB] border border-[#D8D1C3] rounded-lg px-3 py-2 font-mono text-xs text-[#1F1E1B]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1F1E1B] mb-1">
                  Optional Direct Gemini API Key (Fallback)
                </label>
                <input
                  type="password"
                  value={directGeminiKey}
                  onChange={(e) => setDirectGeminiKey(e.target.value)}
                  placeholder="AIzaSy..."
                  className="w-full bg-[#F5F2EB] border border-[#D8D1C3] rounded-lg px-3 py-2 font-mono text-xs text-[#1F1E1B]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 mt-5">
              <button
                onClick={() => {
                  setShowSettingsModal(false);
                  notify('Settings saved.');
                }}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#2C3E2D] hover:bg-[#223123] text-white cursor-pointer"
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
