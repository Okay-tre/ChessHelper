import React, { useState, useEffect, useMemo } from 'react';
import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
} from 'firebase/auth';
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
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Loader2,
  Download,
  Trash2,
  X,
  LogIn,
  LogOut,
  ShieldCheck,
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
const googleProvider = new GoogleAuthProvider();

// Your live Cloudflare Worker endpoint (holds your hidden GEMINI_API_KEY)
const DEFAULT_WORKER_URL = 'https://chesshelper-coach.patteri6907.workers.dev';

// ============================================================================
// CHESS ENGINE & BOARD LOGIC (Self-contained, zero external chess.js errors)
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

  // Castling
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
    // En passant capture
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

      // Slight positional bonus for central control
      if (centerSquares.some(([cr, cc]) => cr === r && cc === c)) {
        score += isW ? 0.25 : -0.25;
      }
    }
  }
  return Math.round(score * 10) / 10;
}

function findSuggestedBestMove(board, isWhiteTurn) {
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

function parseSinglePgn(rawPgn, index = 0) {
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
  const frames = [
    {
      ply: 0,
      san: 'Start',
      turn: 'w',
      board: cloneBoard(board),
      from: null,
      to: null,
      eval: 0.2,
      tag: null,
      bestMove: null,
    },
  ];

  tokens.forEach((san, idx) => {
    const isWhite = idx % 2 === 0;
    const res = applySanMove(board, san, isWhite);
    board = res.board;
    frames.push({
      ply: idx + 1,
      san,
      turn: isWhite ? 'w' : 'b',
      board: cloneBoard(board),
      from: res.from,
      to: res.to,
      eval: evaluateBoardHeuristic(board),
      tag: null,
      bestMove: null,
    });
  });

  return {
    id: `game-${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
    white: headers.White || 'White Player',
    black: headers.Black || 'Black Player',
    whiteElo: headers.WhiteElo || '',
    blackElo: headers.BlackElo || '',
    result: headers.Result || '*',
    date: headers.Date || new Date().toISOString().slice(0, 10).replace(/-/g, '.'),
    event: headers.Event || 'Casual Game',
    eco: headers.ECO || '',
    pgn: rawPgn.trim(),
    frames,
    analyzed: false,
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
// SAMPLE STARTER GAME SO BOARD IS IMMEDIATELY INTERACTIVE
// ============================================================================
const SAMPLE_PGN = `[Event "Live Chess"]
[Site "Chess.com"]
[Date "2026.12.01"]
[White "Okay_tre"]
[Black "ClubTactician"]
[Result "0-1"]
[WhiteElo "1240"]
[BlackElo "1265"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Nc3 Nxe4 8. O-O Nxc3 9. bxc3 Bxc3 10. Qb3 Bxa1 11. Bxf7+ Kf8 12. Bg5 Ne7 13. Ne5 Bxd4 14. Bg6 d5 15. Qf3+ Bf5 16. Bxf5 Bxe5 17. Be6+ Bf6 18. Bxf6 gxf6 19. Qxf6+ Ke8 20. Qf7# 1-0`;

// ============================================================================
// MAIN APPLICATION COMPONENT
// ============================================================================
export default function App() {
  // Firebase Auth State
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState('');

  // Games & Board State
  const [games, setGames] = useState(() => [parseSinglePgn(SAMPLE_PGN, 0)]);
  const [selectedGameId, setSelectedGameId] = useState(() => games[0]?.id || '');
  const [currentPly, setCurrentPly] = useState(0);
  const [flipped, setFlipped] = useState(false);

  // Navigation & Modals
  const [activeTab, setActiveTab] = useState('review'); // 'review' | 'insights'
  const [showImportModal, setShowImportModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);

  // Chess.com & PGN Import State
  const [chessComUser, setChessComUser] = useState(() => localStorage.getItem('ch_chesscom_user') || '');
  const [fetchingChessCom, setFetchingChessCom] = useState(false);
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

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  // Listen to Firebase Auth session
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthLoading(false);
    });
    return () => unsub();
  }, []);

  // Persist user preferences locally
  useEffect(() => {
    localStorage.setItem('ch_chesscom_user', chessComUser);
  }, [chessComUser]);

  useEffect(() => {
    localStorage.setItem('ch_worker_url', workerEndpoint);
  }, [workerEndpoint]);

  useEffect(() => {
    localStorage.setItem('ch_gemini_key', directGeminiKey);
  }, [directGeminiKey]);

  const activeGame = useMemo(
    () => games.find((g) => g.id === selectedGameId) || games[0],
    [games, selectedGameId]
  );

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

  // Sign In / Sign Out Handlers
  const handleGoogleSignIn = async () => {
    setAuthError('');
    try {
      await signInWithPopup(auth, googleProvider);
      notify('Signed in with Google.');
    } catch (err) {
      console.error(err);
      setAuthError(err.message || 'Google sign-in failed. Check Authorized Domains in Firebase.');
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    notify('Signed out.');
  };

  // Call Gemini via Authenticated Cloudflare Worker OR Direct API Key
  const callCoachAI = async (prompt) => {
    // 1. Prefer Authenticated Cloudflare Worker if URL is set
    if (workerEndpoint.trim()) {
      const idToken = user ? await user.getIdToken() : '';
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

    // 2. Fallback to Direct Gemini API Key in browser localStorage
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

  // Fetch Recent Games from Chess.com Public API
  const handleFetchChessCom = async () => {
    const username = chessComUser.trim().toLowerCase();
    if (!username) {
      notify('Enter a Chess.com username first.');
      return;
    }
    setFetchingChessCom(true);
    try {
      const archivesRes = await fetch(`https://api.chess.com/pub/player/${username}/games/archives`);
      if (!archivesRes.ok) throw new Error('Chess.com user not found.');
      const archivesData = await archivesRes.json();
      const archives = archivesData.archives || [];
      if (archives.length === 0) throw new Error('No public games found for this user.');

      const latestArchiveUrl = archives[archives.length - 1];
      const gamesRes = await fetch(latestArchiveUrl);
      const gamesData = await gamesRes.json();
      const rawGames = (gamesData.games || []).slice(-12).reverse();

      const parsed = rawGames
        .filter((g) => g.pgn)
        .map((g, idx) => parseSinglePgn(g.pgn, idx));

      if (parsed.length === 0) throw new Error('No PGN data found in recent games.');

      setGames((prev) => [...parsed, ...prev]);
      setSelectedGameId(parsed[0].id);
      setCurrentPly(0);
      setMoveExplanation('');
      setShowImportModal(false);
      notify(`Imported ${parsed.length} recent games for ${username}!`);
    } catch (err) {
      notify(err.message || 'Failed to fetch from Chess.com');
    } finally {
      setFetchingChessCom(false);
    }
  };

  // Import Pasted PGNs
  const handleBulkPgnImport = () => {
    if (!bulkPgnInput.trim()) return;
    const parsed = parseBulkPgns(bulkPgnInput);
    setGames((prev) => [...parsed, ...prev]);
    setSelectedGameId(parsed[0].id);
    setCurrentPly(0);
    setBulkPgnInput('');
    setMoveExplanation('');
    setShowImportModal(false);
    notify(`Added ${parsed.length} game(s) to your library.`);
  };

  // Run Move-by-Move Tactical & Best-Move Scan on Active Game
  const analyzeActiveGame = () => {
    if (!activeGame) return;
    let blunders = 0;
    let mistakes = 0;

    const updatedFrames = activeGame.frames.map((frame, idx) => {
      if (idx === 0) return frame;
      const prevFrame = activeGame.frames[idx - 1];
      const isWhiteMove = frame.turn === 'w';
      const evalDelta = isWhiteMove
        ? frame.eval - prevFrame.eval
        : prevFrame.eval - frame.eval;

      let tag = 'good';
      if (evalDelta <= -2.5) {
        tag = 'blunder';
        blunders++;
      } else if (evalDelta <= -1.2) {
        tag = 'mistake';
        mistakes++;
      } else if (evalDelta >= 0.8) {
        tag = 'great';
      }

      const bestMove =
        tag === 'blunder' || tag === 'mistake'
          ? findSuggestedBestMove(prevFrame.board, isWhiteMove)
          : null;

      return { ...frame, tag, bestMove };
    });

    setGames((prev) =>
      prev.map((g) =>
        g.id === activeGame.id
          ? { ...g, frames: updatedFrames, analyzed: true, blunders, mistakes }
          : g
      )
    );
    notify(`Scan complete: ${blunders} blunder(s), ${mistakes} mistake(s) flagged.`);
  };

  // Ask Gemini to Explain the Current Position & Best Move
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
        ? `The engine suggests ${currentFrame.bestMove.san} (from ${currentFrame.bestMove.from} to ${currentFrame.bestMove.to}) instead.`
        : '';

      const prompt = `Analyze this chess position for a visual learner:
- White: ${activeGame.white} (${activeGame.whiteElo || '?'}) vs Black: ${activeGame.black} (${activeGame.blackElo || '?'})
- Moves played up to this point: ${moveHistory || 'Starting position'}
- Last move played: ${currentFrame.san} (Eval: ${currentFrame.eval > 0 ? '+' : ''}${currentFrame.eval})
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

  // Scan All Imported Games for Long-Term Patterns
  const handleGenerateLongTermInsights = async () => {
    if (games.length === 0) return;
    setLoadingLongTerm(true);
    setLongTermReport('');
    try {
      const summaries = games
        .slice(0, 15)
        .map((g, i) => {
          const openingMoves = g.frames
            .slice(1, 13)
            .map((f) => f.san)
            .join(' ');
          return `Game ${i + 1}: ${g.white} vs ${g.black} | Result: ${g.result} | Opening: ${openingMoves}`;
        })
        .join('\n');

      const prompt = `You are reviewing a batch of ${Math.min(games.length, 15)} games for player "${chessComUser || activeGame?.white || 'the student'}".
Here are the game summaries and opening sequences:
${summaries}

Provide a structured, honest long-term coaching report with:
1. **Opening Repertoire & Early Tendencies** (what structures they reach and where trouble starts)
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

  // ============================================================================
  // GATEKEEPER: REQUIRE GOOGLE SIGN-IN SO ONLY YOU CAN USE YOUR GEMINI WORKER
  // ============================================================================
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
            Sign in with your authorized Google account to access your Chess.com game library, move-by-move visual analysis, and private Gemini coach.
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

          <p className="mt-4 text-[11px] text-[#7A756B] text-center">
            Protected by Firebase Authentication &amp; Cloudflare Worker Email Whitelist
          </p>
        </div>
      </div>
    );
  }

  // ============================================================================
  // BOARD COORDINATE & SVG ARROW HELPERS
  // ============================================================================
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
      {/* Toast Notification */}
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
            <h1 className="font-serif text-xl font-bold tracking-tight text-[#1F1E1B]">
              ChessHelper
            </h1>
            <p className="text-[11px] text-[#6B675E]">
              Visual Game Review &amp; Long-Term Coaching
            </p>
          </div>

          {/* Primary View Switcher */}
          <nav className="flex items-center bg-[#EFECE4] p-1 rounded-xl border border-[#DFD8C8]">
            <button
              onClick={() => setActiveTab('review')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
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
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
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
          <button
            onClick={() => setShowImportModal(true)}
            className="flex items-center gap-1.5 bg-[#2C3E2D] hover:bg-[#223123] text-[#FAF8F4] px-3.5 py-2 rounded-xl text-xs font-semibold transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Import Games</span>
          </button>

          <button
            onClick={() => setShowSettingsModal(true)}
            className="flex items-center gap-1.5 bg-[#EFECE4] hover:bg-[#E4DFD3] text-[#1F1E1B] border border-[#D8D1C3] px-3 py-2 rounded-xl text-xs font-medium transition cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>API &amp; Worker</span>
          </button>

          <button
            onClick={handleSignOut}
            title={`Signed in as ${user.email}`}
            className="flex items-center gap-1.5 bg-[#FAF8F4] hover:bg-[#EFECE4] text-[#6B675E] border border-[#D8D1C3] px-3 py-2 rounded-xl text-xs font-medium transition cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{user.email?.split('@')[0]}</span>
          </button>
        </div>
      </header>

      {/* ==================================================================== */}
      {/* VIEW 1: MOVE-BY-MOVE BOARD & COACH                                   */}
      {/* ==================================================================== */}
      {activeTab === 'review' ? (
        <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* LEFT COLUMN: CHOOSABLE GAMES LIBRARY (3 cols) */}
          <aside className="lg:col-span-3 bg-[#FAF8F4] border border-[#D8D1C3] rounded-2xl p-4 flex flex-col max-h-[82vh]">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-serif font-bold text-sm text-[#1F1E1B]">
                Games Library ({games.length})
              </h2>
              {games.length > 1 && (
                <button
                  onClick={() => {
                    const first = games[0];
                    setGames([first]);
                    setSelectedGameId(first.id);
                    setCurrentPly(0);
                  }}
                  className="text-[11px] text-[#7A756B] hover:text-[#8A2C22] flex items-center gap-1"
                  title="Clear extra games"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
            </div>

            <div className="space-y-2 overflow-y-auto pr-1 flex-1">
              {games.map((g) => {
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
                        <span>{Math.floor((g.frames.length - 1) / 2)} moves</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* CENTER COLUMN: INTERACTIVE CHESSBOARD & CONTROLS (5 cols) */}
          <section className="lg:col-span-5 flex flex-col items-center">
            {/* Top Player Banner */}
            <div className="w-full max-w-[460px] flex items-center justify-between px-2 py-1.5 text-xs font-semibold text-[#1F1E1B]">
              <span>
                {flipped ? activeGame?.white : activeGame?.black}{' '}
                <span className="text-[#7A756B] font-mono font-normal">
                  ({flipped ? activeGame?.whiteElo || '—' : activeGame?.blackElo || '—'})
                </span>
              </span>
              <span className="font-mono text-xs px-2 py-0.5 rounded bg-[#FAF8F4] border border-[#D8D1C3]">
                Eval: {currentFrame?.eval > 0 ? `+${currentFrame.eval}` : currentFrame?.eval}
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
                              isWhitePiece(piece) ? 'text-white [text-shadow:0_1px_2px_rgba(0,0,0,0.75)]' : 'text-[#1C1B18]'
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

              {/* SVG Overlay for Suggested Best-Move Arrow */}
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
                      <polygon points="0 0, 4 2, 0 4" fill="#1B5E20" opacity="0.9" />
                    </marker>
                  </defs>
                  <line
                    x1={bestArrowStart.x}
                    y1={bestArrowStart.y}
                    x2={bestArrowEnd.x}
                    y2={bestArrowEnd.y}
                    stroke="#1B5E20"
                    strokeWidth="1.8"
                    strokeOpacity="0.88"
                    markerEnd="url(#bestArrowHead)"
                  />
                </svg>
              )}
            </div>

            {/* Bottom Player Banner */}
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

            {/* Playback & Analysis Toolbar */}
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
                  title="Previous move (Left Arrow)"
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
                  title="Next move (Right Arrow)"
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
                onClick={analyzeActiveGame}
                className="bg-[#2C3E2D] hover:bg-[#223123] text-[#FAF8F4] text-xs font-semibold px-3.5 py-2 rounded-lg transition cursor-pointer"
              >
                Analyze Moves
              </button>
            </div>
          </section>

          {/* RIGHT COLUMN: MOVE LIST & GEMINI VISUAL COACH (4 cols) */}
          <section className="lg:col-span-4 flex flex-col gap-4 max-h-[82vh]">
            {/* Move Sheet */}
            <div className="bg-[#FAF8F4] border border-[#D8D1C3] rounded-2xl p-4 flex-1 overflow-y-auto min-h-[200px]">
              <h3 className="font-serif font-bold text-sm text-[#1F1E1B] mb-2.5">
                Move Sheet
              </h3>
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
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#C62828] text-white">
                          ??
                        </span>
                      )}
                      {frame.tag === 'mistake' && (
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#EF6C00] text-white">
                          ?
                        </span>
                      )}
                      {frame.tag === 'great' && (
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#2E7D32] text-white">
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
                  <strong>Suggested Best Move:</strong>{' '}
                  <span className="font-mono font-bold">{currentFrame.bestMove.san}</span> (shown by the green arrow on the board)
                </div>
              )}

              <div className="text-xs text-[#2C2A25] leading-relaxed whitespace-pre-wrap max-h-56 overflow-y-auto bg-[#F5F2EB] p-3 rounded-xl border border-[#E5DFD2]">
                {moveExplanation ||
                  'Step to any move on the board and click "Explain Position" to get a visual breakdown from your Gemini coach.'}
              </div>
            </div>
          </section>
        </main>
      ) : (
        /* ================================================================== */
        /* VIEW 2: LONG-TERM MULTI-GAME INSIGHTS                              */
        /* ================================================================== */
        <main className="flex-1 max-w-4xl w-full mx-auto p-6">
          <div className="bg-[#FAF8F4] border border-[#D8D1C3] rounded-2xl p-6 sm:p-8 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#E5DFD2]">
              <div>
                <h2 className="font-serif text-2xl font-bold text-[#1F1E1B]">
                  Long-Term Pattern Scan
                </h2>
                <p className="text-xs text-[#5C584F] mt-1">
                  Scans all {games.length} game(s) in your library to spot recurring opening habits, tactical blind spots, and training priorities.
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
                    <span>Scanning {games.length} Games…</span>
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
                'Import your recent games via Chess.com username or bulk PGN paste, then click "Run Long-Term Scan" to generate your personalized multi-game report.'}
            </div>
          </div>
        </main>
      )}

      {/* ==================================================================== */}
      {/* MODAL 1: IMPORT GAMES (CHESS.COM USERNAME + BULK PGN)                */}
      {/* ==================================================================== */}
      {showImportModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-[#FAF8F4] border border-[#D8D1C3] rounded-2xl max-w-lg w-full p-6 shadow-xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-serif text-lg font-bold text-[#1F1E1B]">
                Import Games
              </h3>
              <button
                onClick={() => setShowImportModal(false)}
                className="text-[#6B675E] hover:text-[#1F1E1B]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Chess.com Public API Fetcher */}
            <div className="mb-5 pb-5 border-b border-[#E5DFD2]">
              <label className="block text-xs font-bold text-[#1F1E1B] mb-1.5">
                Fetch Recent Games from Chess.com
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={chessComUser}
                  onChange={(e) => setChessComUser(e.target.value)}
                  placeholder="Enter Chess.com username (e.g. hikaru)"
                  className="flex-1 bg-[#F5F2EB] border border-[#D8D1C3] rounded-xl px-3 py-2 text-xs text-[#1F1E1B]"
                />
                <button
                  onClick={handleFetchChessCom}
                  disabled={fetchingChessCom}
                  className="bg-[#2C3E2D] hover:bg-[#223123] disabled:opacity-50 text-[#FAF8F4] px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  {fetchingChessCom ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>Fetch</span>
                </button>
              </div>
            </div>

            {/* Bulk PGN Textarea */}
            <div>
              <label className="block text-xs font-bold text-[#1F1E1B] mb-1.5">
                Or Paste One or Multiple PGNs
              </label>
              <textarea
                rows={5}
                value={bulkPgnInput}
                onChange={(e) => setBulkPgnInput(e.target.value)}
                placeholder={'[Event "Live Chess"]\n[White "Player1"]\n[Black "Player2"]\n\n1. e4 e5 2. Nf3 Nc6...'}
                className="w-full bg-[#F5F2EB] border border-[#D8D1C3] rounded-xl p-3 font-mono text-xs text-[#1F1E1B]"
              />
              <div className="flex justify-end mt-3">
                <button
                  onClick={handleBulkPgnImport}
                  className="bg-[#2C3E2D] hover:bg-[#223123] text-[#FAF8F4] px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Add PGNs to Library</span>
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
            <p className="text-xs text-[#6B675E] mb-4 leading-relaxed">
              Your Cloudflare Worker automatically receives your signed-in Google Auth token so only your whitelisted Gmail can call Gemini.
            </p>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#1F1E1B] mb-1">
                  Option A: Authenticated Cloudflare Worker URL (Recommended)
                </label>
                <input
                  type="text"
                  value={workerEndpoint}
                  onChange={(e) => setWorkerEndpoint(e.target.value)}
                  placeholder="https://chesshelper-coach.patteri6907.workers.dev"
                  className="w-full bg-[#F5F2EB] border border-[#D8D1C3] rounded-lg px-3 py-2 font-mono text-xs text-[#1F1E1B]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1F1E1B] mb-1">
                  Option B: Direct Gemini API Key (Fallback if Worker URL is blank)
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
                  notify('Connection settings saved.');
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
