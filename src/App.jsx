import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  RotateCw,
  Download,
  Search,
  Sparkles,
  BookOpen,
  BarChart3,
  CheckCircle2,
  AlertTriangle,
  Settings,
  Play,
  FileText,
  User,
  Award,
  Layers,
  X
} from 'lucide-react';

// ============================================================================
// 1. LIGHTWEIGHT SELF-CONTAINED CHESS ENGINE & PGN PARSER
// ============================================================================
// We include a clean, self-contained chess rules & PGN parser so `src/App.jsx`
// works immediately in any React preview or Vite build without extra installs.

const PIECE_VALUES = { p: 1, n: 3.2, b: 3.3, r: 5, q: 9, k: 0 };

const PIECE_SVGS = {
  wP: 'https://upload.wikimedia.org/wikipedia/commons/4/45/Chess_plt45.svg',
  wN: 'https://upload.wikimedia.org/wikipedia/commons/7/70/Chess_nlt45.svg',
  wB: 'https://upload.wikimedia.org/wikipedia/commons/b/b1/Chess_blt45.svg',
  wR: 'https://upload.wikimedia.org/wikipedia/commons/7/72/Chess_rlt45.svg',
  wQ: 'https://upload.wikimedia.org/wikipedia/commons/1/15/Chess_qlt45.svg',
  wK: 'https://upload.wikimedia.org/wikipedia/commons/4/42/Chess_klt45.svg',
  bP: 'https://upload.wikimedia.org/wikipedia/commons/c/c7/Chess_pdt45.svg',
  bN: 'https://upload.wikimedia.org/wikipedia/commons/e/ef/Chess_ndt45.svg',
  bB: 'https://upload.wikimedia.org/wikipedia/commons/9/98/Chess_bdt45.svg',
  bR: 'https://upload.wikimedia.org/wikipedia/commons/f/ff/Chess_rdt45.svg',
  bQ: 'https://upload.wikimedia.org/wikipedia/commons/4/47/Chess_qdt45.svg',
  bK: 'https://upload.wikimedia.org/wikipedia/commons/f/f0/Chess_kdt45.svg',
};

function createInitialBoard() {
  const b = Array(8).fill(null).map(() => Array(8).fill(null));
  const backRank = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  for (let c = 0; c < 8; c++) {
    b[0][c] = { color: 'b', type: backRank[c] };
    b[1][c] = { color: 'b', type: 'p' };
    b[6][c] = { color: 'w', type: 'p' };
    b[7][c] = { color: 'w', type: backRank[c] };
  }
  return b;
}

function cloneBoard(board) {
  return board.map(row => row.map(cell => (cell ? { ...cell } : null)));
}

function sqToCoords(sq) {
  const col = sq.charCodeAt(0) - 97;
  const row = 8 - parseInt(sq[1], 10);
  return { row, col };
}

function coordsToSq(row, col) {
  return String.fromCharCode(97 + col) + (8 - row);
}

function inBounds(r, c) {
  return r >= 0 && r < 8 && c >= 0 && c < 8;
}

// Generate pseudo-legal moves for a piece at (r, c)
function getPieceMoves(board, r, c, epTarget = null, castling = { wK: true, wQ: true, bK: true, bQ: true }) {
  const piece = board[r][c];
  if (!piece) return [];
  const { color, type } = piece;
  const enemy = color === 'w' ? 'b' : 'w';
  const moves = [];

  const addMove = (toR, toC, extra = {}) => {
    moves.push({
      from: coordsToSq(r, c),
      to: coordsToSq(toR, toC),
      fromR: r,
      fromC: c,
      toR,
      toC,
      piece: type,
      color,
      captured: board[toR][toC]?.type || extra.captured || null,
      ...extra
    });
  };

  if (type === 'p') {
    const dir = color === 'w' ? -1 : 1;
    const startRow = color === 'w' ? 6 : 1;
    const promoRow = color === 'w' ? 0 : 7;

    if (inBounds(r + dir, c) && !board[r + dir][c]) {
      if (r + dir === promoRow) {
        ['q', 'r', 'b', 'n'].forEach(p => addMove(r + dir, c, { promotion: p }));
      } else {
        addMove(r + dir, c);
        if (r === startRow && !board[r + dir * 2][c]) {
          addMove(r + dir * 2, c, { doublePawn: true });
        }
      }
    }
    [-1, 1].forEach(dc => {
      const nr = r + dir;
      const nc = c + dc;
      if (inBounds(nr, nc)) {
        if (board[nr][nc] && board[nr][nc].color === enemy) {
          if (nr === promoRow) {
            ['q', 'r', 'b', 'n'].forEach(p => addMove(nr, nc, { promotion: p }));
          } else {
            addMove(nr, nc);
          }
        } else if (epTarget && coordsToSq(nr, nc) === epTarget) {
          addMove(nr, nc, { enPassant: true, captured: 'p' });
        }
      }
    });
  } else if (type === 'n') {
    [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]].forEach(([dr, dc]) => {
      const nr = r + dr, nc = c + dc;
      if (inBounds(nr, nc) && (!board[nr][nc] || board[nr][nc].color === enemy)) {
        addMove(nr, nc);
      }
    });
  } else if (type === 'k') {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr, nc = c + dc;
        if (inBounds(nr, nc) && (!board[nr][nc] || board[nr][nc].color === enemy)) {
          addMove(nr, nc);
        }
      }
    }
    // Castling
    if (color === 'w' && r === 7 && c === 4) {
      if (castling.wK && !board[7][5] && !board[7][6] && board[7][7]?.type === 'r') {
        addMove(7, 6, { castle: 'K' });
      }
      if (castling.wQ && !board[7][3] && !board[7][2] && !board[7][1] && board[7][0]?.type === 'r') {
        addMove(7, 2, { castle: 'Q' });
      }
    }
    if (color === 'b' && r === 0 && c === 4) {
      if (castling.bK && !board[0][5] && !board[0][6] && board[0][7]?.type === 'r') {
        addMove(0, 6, { castle: 'K' });
      }
      if (castling.bQ && !board[0][3] && !board[0][2] && !board[0][1] && board[0][0]?.type === 'r') {
        addMove(0, 2, { castle: 'Q' });
      }
    }
  } else {
    const dirs = [];
    if (type === 'r' || type === 'q') dirs.push([-1, 0], [1, 0], [0, -1], [0, 1]);
    if (type === 'b' || type === 'q') dirs.push([-1, -1], [-1, 1], [1, -1], [1, 1]);
    dirs.forEach(([dr, dc]) => {
      let nr = r + dr, nc = c + dc;
      while (inBounds(nr, nc)) {
        if (!board[nr][nc]) {
          addMove(nr, nc);
        } else {
          if (board[nr][nc].color === enemy) addMove(nr, nc);
          break;
        }
        nr += dr;
        nc += dc;
      }
    });
  }

  return moves;
}

function isKingInCheck(board, color) {
  let kingR = -1, kingC = -1;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (board[r][c]?.color === color && board[r][c]?.type === 'k') {
        kingR = r;
        kingC = c;
      }
    }
  }
  if (kingR === -1) return false;
  const enemy = color === 'w' ? 'b' : 'w';
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (board[r][c]?.color === enemy) {
        const attacks = getPieceMoves(board, r, c, null, { wK: false, wQ: false, bK: false, bQ: false });
        if (attacks.some(m => m.toR === kingR && m.toC === kingC)) return true;
      }
    }
  }
  return false;
}

function applyMoveToState(state, move) {
  const nextBoard = cloneBoard(state.board);
  const nextCastling = { ...state.castling };
  let nextEp = null;

  const movingPiece = { ...nextBoard[move.fromR][move.fromC] };
  nextBoard[move.fromR][move.fromC] = null;

  if (move.enPassant) {
    const capRow = movingPiece.color === 'w' ? move.toR + 1 : move.toR - 1;
    nextBoard[capRow][move.toC] = null;
  }

  if (move.castle) {
    const row = movingPiece.color === 'w' ? 7 : 0;
    if (move.castle === 'K') {
      nextBoard[row][5] = nextBoard[row][7];
      nextBoard[row][7] = null;
    } else {
      nextBoard[row][3] = nextBoard[row][0];
      nextBoard[row][0] = null;
    }
  }

  if (move.promotion) {
    movingPiece.type = move.promotion;
  }

  nextBoard[move.toR][move.toC] = movingPiece;

  if (move.doublePawn) {
    const epRow = movingPiece.color === 'w' ? move.fromR - 1 : move.fromR + 1;
    nextEp = coordsToSq(epRow, move.fromC);
  }

  if (movingPiece.type === 'k') {
    if (movingPiece.color === 'w') { nextCastling.wK = false; nextCastling.wQ = false; }
    else { nextCastling.bK = false; nextCastling.bQ = false; }
  }
  if (move.from === 'h1' || move.to === 'h1') nextCastling.wK = false;
  if (move.from === 'a1' || move.to === 'a1') nextCastling.wQ = false;
  if (move.from === 'h8' || move.to === 'h8') nextCastling.bK = false;
  if (move.from === 'a8' || move.to === 'a8') nextCastling.bQ = false;

  return {
    board: nextBoard,
    turn: state.turn === 'w' ? 'b' : 'w',
    epTarget: nextEp,
    castling: nextCastling
  };
}

function getAllLegalMoves(state) {
  const legal = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (state.board[r][c]?.color === state.turn) {
        const candidates = getPieceMoves(state.board, r, c, state.epTarget, state.castling);
        candidates.forEach(m => {
          const nextState = applyMoveToState(state, m);
          if (!isKingInCheck(nextState.board, state.turn)) {
            legal.push(m);
          }
        });
      }
    }
  }
  return legal;
}

function parseSANMove(state, sanRaw) {
  const clean = sanRaw.replace(/[+#!?]+/g, '').trim();
  const legalMoves = getAllLegalMoves(state);

  if (clean === 'O-O' || clean === '0-0') {
    return legalMoves.find(m => m.castle === 'K') || null;
  }
  if (clean === 'O-O-O' || clean === '0-0-0') {
    return legalMoves.find(m => m.castle === 'Q') || null;
  }

  let promo = null;
  let san = clean;
  if (san.includes('=')) {
    const parts = san.split('=');
    san = parts[0];
    promo = parts[1].toLowerCase();
  }

  const destSq = san.slice(-2);
  const prefix = san.slice(0, -2).replace('x', '');
  let pieceType = 'p';
  let disambig = '';

  if (prefix.length > 0 && /^[KQRBN]/.test(prefix[0])) {
    pieceType = prefix[0].toLowerCase();
    disambig = prefix.slice(1);
  } else {
    disambig = prefix;
  }

  return legalMoves.find(m => {
    if (m.to !== destSq) return false;
    if (m.piece !== pieceType) return false;
    if (promo && m.promotion !== promo) return false;
    if (!promo && m.promotion) return false;
    if (disambig.length === 1) {
      if (/[a-h]/.test(disambig) && m.from[0] !== disambig) return false;
      if (/[1-8]/.test(disambig) && m.from[1] !== disambig) return false;
    } else if (disambig.length === 2) {
      if (m.from !== disambig) return false;
    }
    return true;
  }) || null;
}

function parseSinglePGN(pgnText, fallbackIndex = 0) {
  const headers = {};
  const headerRegex = /\[(\w+)\s+"([^"]*)"\]/g;
  let match;
  while ((match = headerRegex.exec(pgnText)) !== null) {
    headers[match[1]] = match[2];
  }

  let moveBody = pgnText
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\{[^}]*\}/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\$\d+/g, ' ')
    .replace(/\d+\.(\.\.)?/g, ' ')
    .replace(/(1-0|0-1|1\/2-1\/2|\*)\s*$/, ' ')
    .trim();

  const tokens = moveBody.split(/\s+/).filter(Boolean);
  let state = {
    board: createInitialBoard(),
    turn: 'w',
    epTarget: null,
    castling: { wK: true, wQ: true, bK: true, bQ: true }
  };

  const timeline = [{ board: cloneBoard(state.board), turn: 'w', lastMove: null, san: 'Start' }];
  const moves = [];

  for (const token of tokens) {
    const move = parseSANMove(state, token);
    if (!move) break;
    state = applyMoveToState(state, move);
    moves.push({ ...move, san: token });
    timeline.push({
      board: cloneBoard(state.board),
      turn: state.turn,
      lastMove: move,
      san: token
    });
  }

  if (moves.length === 0) return null;

  return {
    id: `${Date.now()}-${fallbackIndex}-${Math.random().toString(36).slice(2, 7)}`,
    event: headers.Event || `Game #${fallbackIndex + 1}`,
    white: headers.White || 'White',
    black: headers.Black || 'Black',
    result: headers.Result || '*',
    date: headers.Date || '',
    pgn: pgnText,
    moves,
    timeline,
    analysis: null
  };
}

// Positional + Material Evaluation for move-by-move engine feedback
function evaluatePosition(board) {
  let score = 0;
  const centerBonus = [
    [0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0],
    [0, 0.05, 0.15, 0.25, 0.25, 0.15, 0.05, 0],
    [0, 0.05, 0.25, 0.40, 0.40, 0.25, 0.05, 0],
    [0, 0.05, 0.25, 0.40, 0.40, 0.25, 0.05, 0],
    [0, 0.05, 0.15, 0.25, 0.25, 0.15, 0.05, 0],
    [0, 0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0],
    [0, 0, 0, 0, 0, 0, 0, 0]
  ];

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (!p) continue;
      let val = PIECE_VALUES[p.type];
      if (p.type === 'p' || p.type === 'n' || p.type === 'b') {
        val += centerBonus[r][c];
      }
      score += p.color === 'w' ? val : -val;
    }
  }
  return Number(score.toFixed(2));
}

function formatMoveSAN(move) {
  if (move.castle === 'K') return 'O-O';
  if (move.castle === 'Q') return 'O-O-O';
  const pieceLetter = move.piece === 'p' ? '' : move.piece.toUpperCase();
  const cap = move.captured ? (move.piece === 'p' ? `${move.from[0]}x` : 'x') : '';
  const promo = move.promotion ? `=${move.promotion.toUpperCase()}` : '';
  return `${pieceLetter}${cap}${move.to}${promo}`;
}

function analyzeGameMoves(game) {
  let state = {
    board: createInitialBoard(),
    turn: 'w',
    epTarget: null,
    castling: { wK: true, wQ: true, bK: true, bQ: true }
  };

  const results = [];

  game.moves.forEach((playedMove, idx) => {
    const legalMoves = getAllLegalMoves(state);
    let bestMove = legalMoves[0] || playedMove;
    let bestEval = state.turn === 'w' ? -999 : 999;

    // 1-ply + opponent best reply check (mini-minimax) so hanging pieces are caught immediately
    for (const cand of legalMoves) {
      const afterCand = applyMoveToState(state, cand);
      const replies = getAllLegalMoves(afterCand);
      let replyWorst = afterCand.turn === 'w' ? -999 : 999;

      if (replies.length === 0) {
        replyWorst = isKingInCheck(afterCand.board, afterCand.turn)
          ? (afterCand.turn === 'w' ? -99 : 99)
          : 0;
      } else {
        // Sample captures & checks first for fast tactical accuracy
        const tacticalReplies = replies.filter(r => r.captured || r.promotion).slice(0, 12);
        const sampleSet = tacticalReplies.length > 0 ? tacticalReplies : replies.slice(0, 6);
        for (const rep of sampleSet) {
          const afterRep = applyMoveToState(afterCand, rep);
          const ev = evaluatePosition(afterRep.board);
          if (afterCand.turn === 'w' && ev > replyWorst) replyWorst = ev;
          if (afterCand.turn === 'b' && ev < replyWorst) replyWorst = ev;
        }
      }

      if (state.turn === 'w' && replyWorst > bestEval) {
        bestEval = replyWorst;
        bestMove = cand;
      } else if (state.turn === 'b' && replyWorst < bestEval) {
        bestEval = replyWorst;
        bestMove = cand;
      }
    }

    // Evaluate played move using the same 2-ply tactical lens
    const afterPlayed = applyMoveToState(state, playedMove);
    const playedReplies = getAllLegalMoves(afterPlayed);
    let actualEval = evaluatePosition(afterPlayed.board);

    if (playedReplies.length > 0) {
      const tacticalReplies = playedReplies.filter(r => r.captured || r.promotion).slice(0, 12);
      const sampleSet = tacticalReplies.length > 0 ? tacticalReplies : playedReplies.slice(0, 6);
      let worstForMover = afterPlayed.turn === 'w' ? -999 : 999;
      for (const rep of sampleSet) {
        const afterRep = applyMoveToState(afterPlayed, rep);
        const ev = evaluatePosition(afterRep.board);
        if (afterPlayed.turn === 'w' && ev > worstForMover) worstForMover = ev;
        if (afterPlayed.turn === 'b' && ev < worstForMover) worstForMover = ev;
      }
      actualEval = worstForMover;
    }

    const cpLoss = state.turn === 'w' ? bestEval - actualEval : actualEval - bestEval;
    let classification = 'good';
    if (cpLoss >= 2.0) classification = 'blunder';
    else if (cpLoss >= 1.0) classification = 'mistake';
    else if (cpLoss >= 0.5) classification = 'inaccuracy';

    results.push({
      ply: idx + 1,
      moveNumber: Math.floor(idx / 2) + 1,
      color: state.turn,
      playedSan: playedMove.san,
      playedFrom: playedMove.from,
      playedTo: playedMove.to,
      bestSan: formatMoveSAN(bestMove),
      bestFrom: bestMove.from,
      bestTo: bestMove.to,
      evalScore: actualEval,
      bestEval,
      cpLoss: Number(Math.max(0, cpLoss).toFixed(2)),
      classification
    });

    state = afterPlayed;
  });

  return results;
}

// ============================================================================
// 2. SAMPLE GAMES FOR IMMEDIATE FIRST LAUNCH
// ============================================================================
const STARTER_PGNS = `[Event "Rapid 10|0"]
[White "ClubPlayer"]
[Black "TacticalBot"]
[Result "0-1"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. Ng5 d5 5. exd5 Nxd5 6. Nxf7 Kxf7 7. Qf3+ Ke6 8. Nc3 Nb4 9. Qe4 c6 10. a3 Na6 11. d4 Nc7 12. Qxe5+ Kf7 0-1

[Event "Blitz 3|2"]
[White "PositionalMind"]
[Black "ClubPlayer"]
[Result "1-0"]

1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 6. Nf3 Nbd7 7. Qc2 c6 8. Bd3 dxc4 9. Bxc4 Nd5 10. Bxe7 Qxe7 11. O-O Nxc3 12. bxc3 e5 13. Bd3 h6 14. Rfe1 Re8 15. e4 Qf6 16. Rad1 exd4 17. cxd4 Qg6 18. e5 1-0`;

// ============================================================================
// 3. MAIN APPLICATION COMPONENT (src/App.jsx)
// ============================================================================
export default function App() {
  // Navigation & View Mode
  const [activeTab, setActiveTab] = useState('board'); // 'board' | 'insights'
  const [showImportModal, setShowImportModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);

  // Games & Board State
  const [games, setGames] = useState([]);
  const [selectedGameId, setSelectedGameId] = useState(null);
  const [currentPly, setCurrentPly] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Chess.com & PGN Importer State
  const [chessComUser, setChessComUser] = useState('');
  const [importLimit, setImportLimit] = useState(20);
  const [bulkPgnText, setBulkPgnText] = useState('');
  const [isFetchingChessCom, setIsFetchingChessCom] = useState(false);

  // Gemini API & Coach State
  // Note: When running inside this environment, leaving apiKey blank uses the runtime key automatically.
  // When deployed to GitHub Pages, users can paste their own Gemini API key OR their Firebase Function URL.
  const [geminiKey, setGeminiKey] = useState('');
  const [firebaseEndpoint, setFirebaseEndpoint] = useState('');
  const [coachResponse, setCoachResponse] = useState('');
  const [isCoachLoading, setIsCoachLoading] = useState(false);

  // Insights Mode State
  const [insightsReport, setInsightsReport] = useState('');
  const [isInsightsLoading, setIsInsightsLoading] = useState(false);
  const [customQuestion, setCustomQuestion] = useState('');

  // Status Banner / Notification
  const [notice, setNotice] = useState(null);

  const notify = (text, type = 'info') => {
    setNotice({ text, type });
    setTimeout(() => setNotice(null), 4000);
  };

  // Load starter games on mount
  useEffect(() => {
    const blocks = STARTER_PGNS.split(/(?=\[Event\s+")/g).filter(b => b.trim());
    const parsed = blocks.map((b, i) => parseSinglePGN(b, i)).filter(Boolean);
    if (parsed.length > 0) {
      setGames(parsed);
      setSelectedGameId(parsed[0].id);
    }
  }, []);

  const activeGame = useMemo(
    () => games.find(g => g.id === selectedGameId) || games[0] || null,
    [games, selectedGameId]
  );

  // Keyboard navigation (Left / Right arrows)
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if (!activeGame) return;
      if (e.key === 'ArrowRight') {
        setCurrentPly(p => Math.min(activeGame.moves.length, p + 1));
      } else if (e.key === 'ArrowLeft') {
        setCurrentPly(p => Math.max(0, p - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeGame]);

  // Select a game from the menu
  const handleSelectGame = (game) => {
    setSelectedGameId(game.id);
    setCurrentPly(0);
    setCoachResponse('');
    if (chessComUser && game.black.toLowerCase() === chessComUser.trim().toLowerCase()) {
      setFlipped(true);
    } else if (chessComUser && game.white.toLowerCase() === chessComUser.trim().toLowerCase()) {
      setFlipped(false);
    }
  };

  // Fetch games directly from Chess.com Public API
  const handleFetchChessCom = async () => {
    const user = chessComUser.trim().toLowerCase();
    if (!user) {
      notify('Enter a Chess.com username first.', 'error');
      return;
    }
    setIsFetchingChessCom(true);
    try {
      const archivesRes = await fetch(`https://api.chess.com/pub/player/${user}/games/archives`);
      if (!archivesRes.ok) throw new Error('Player not found on Chess.com.');
      const { archives = [] } = await archivesRes.json();
      if (archives.length === 0) throw new Error('No public games found for that player.');

      let rawGames = [];
      for (let i = archives.length - 1; i >= 0 && rawGames.length < importLimit; i--) {
        const monthRes = await fetch(archives[i]);
        const monthJson = await monthRes.json();
        const reversed = (monthJson.games || []).slice().reverse();
        rawGames = rawGames.concat(reversed);
      }

      const parsed = rawGames
        .slice(0, importLimit)
        .filter(g => g.pgn && g.rules === 'chess')
        .map((g, idx) => {
          const item = parseSinglePGN(g.pgn, idx);
          if (!item) return null;
          return {
            ...item,
            white: g.white?.username || item.white,
            black: g.black?.username || item.black,
            event: `${(g.time_class || 'Chess.com').toUpperCase()} • ${item.date}`
          };
        })
        .filter(Boolean);

      if (parsed.length === 0) throw new Error('Could not parse standard chess games.');

      setGames(parsed);
      setSelectedGameId(parsed[0].id);
      setCurrentPly(0);
      setShowImportModal(false);
      notify(`Imported ${parsed.length} recent games for ${user}.`);
    } catch (err) {
      notify(err.message || 'Failed to fetch Chess.com games.', 'error');
    } finally {
      setIsFetchingChessCom(false);
    }
  };

  // Import pasted PGNs
  const handleImportBulkPgn = () => {
    const text = bulkPgnText.trim();
    if (!text) {
      notify('Paste at least one PGN first.', 'error');
      return;
    }
    const blocks = text.split(/(?=\[Event\s+")/g).filter(b => b.trim());
    const parsed = blocks.map((b, i) => parseSinglePGN(b, i)).filter(Boolean);
    if (parsed.length === 0) {
      notify('Could not parse any valid PGN moves.', 'error');
      return;
    }
    setGames(parsed);
    setSelectedGameId(parsed[0].id);
    setCurrentPly(0);
    setShowImportModal(false);
    notify(`Loaded ${parsed.length} game(s) from PGN.`);
  };

  // Scan single game or all games
  const handleScanGame = (targetId = activeGame?.id) => {
    if (!targetId) return;
    setGames(prev =>
      prev.map(g => (g.id === targetId ? { ...g, analysis: analyzeGameMoves(g) } : g))
    );
    notify('Move-by-move scan complete. Best-move arrows are now active.');
  };

  const handleScanAllGames = () => {
    setGames(prev =>
      prev.map(g => (g.analysis ? g : { ...g, analysis: analyzeGameMoves(g) }))
    );
    notify(`Scanned all ${games.length} games for long-term insights.`);
  };

  // Call Gemini API (supports Firebase Function endpoint OR direct Gemini API key / runtime key)
  const queryGeminiCoach = async (promptText, systemRole) => {
    const payload = {
      contents: [{ parts: [{ text: promptText }] }],
      systemInstruction: {
        parts: [{ text: systemRole }]
      }
    };

    // Route 1: Custom Firebase Backend Endpoint (recommended for GitHub Pages)
    if (firebaseEndpoint.trim()) {
      const res = await fetch(firebaseEndpoint.trim(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: promptText, systemInstruction: systemRole })
      });
      if (!res.ok) throw new Error(`Firebase backend returned ${res.status}`);
      const data = await res.json();
      return data.reply || data.text || 'No response from backend.';
    }

    // Route 2: Direct Gemini API (uses pasted key or Canvas runtime key)
    const keyToUse = geminiKey.trim();
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=${keyToUse}`;

    let lastErr = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (!res.ok) {
          throw new Error(`Gemini API status ${res.status}. Add your API key or Firebase URL in Settings.`);
        }
        const json = await res.json();
        const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!text) throw new Error('Empty response received from Gemini.');
        return text;
      } catch (err) {
        lastErr = err;
        await new Promise(r => setTimeout(r, 1000 * Math.pow(2, attempt)));
      }
    }
    throw lastErr;
  };

  // Explain current move on the board
  const handleExplainCurrentMove = async () => {
    if (!activeGame) return;
    setIsCoachLoading(true);
    setCoachResponse('');

    const moveObj = currentPly > 0 ? activeGame.moves[currentPly - 1] : null;
    const moveEval = activeGame.analysis ? activeGame.analysis[currentPly - 1] : null;
    const recentMoves = activeGame.moves
      .slice(0, currentPly)
      .map((m, i) => (i % 2 === 0 ? `${Math.floor(i / 2) + 1}. ${m.san}` : m.san))
      .join(' ');

    const prompt = `
Game: ${activeGame.white} (White) vs ${activeGame.black} (Black)
Moves played so far: ${recentMoves || 'Starting position'}
Current Move (${currentPly > 0 ? `Move ${Math.ceil(currentPly / 2)}` : 'Start'}): ${
      moveObj ? `${moveObj.color === 'w' ? 'White' : 'Black'} played ${moveObj.san} (${moveObj.from} to ${moveObj.to})` : 'None'
    }
Engine Evaluation: ${
      moveEval
        ? `Classification: ${moveEval.classification.toUpperCase()}. Best move was ${moveEval.bestSan} (${moveEval.bestFrom} to ${moveEval.bestTo}). Eval swing: ${moveEval.cpLoss} pawns.`
        : 'Not scanned yet.'
    }

Explain clearly to a visual chess student:
1. What is happening on the board right now (key squares, diagonals, hanging pieces, or king safety)?
2. Why ${moveEval && moveEval.classification !== 'good' ? `the best move ${moveEval.bestSan} is stronger than ${moveObj?.san}` : 'the current plan makes sense'}?
3. Give one concrete visual habit to remember in similar positions.
    `.trim();

    try {
      const reply = await queryGeminiCoach(
        prompt,
        'You are a thoughtful, classical Chess Coach. Write in clear, calm prose with concise bullet points. Avoid hype or jargon; focus on board geometry, squares, piece coordination, and practical improvement.'
      );
      setCoachResponse(reply);
    } catch (err) {
      setCoachResponse(`Could not reach Gemini Coach: ${err.message}`);
    } finally {
      setIsCoachLoading(false);
    }
  };

  // Generate Long-Term Multi-Game Insights
  const handleGenerateInsights = async (useCustom = false) => {
    const scannedGames = games.filter(g => Array.isArray(g.analysis) && g.analysis.length > 0);
    if (scannedGames.length === 0) {
      notify('Click "Scan All Games" first so the coach has move-by-move data.', 'error');
      return;
    }

    setIsInsightsLoading(true);
    setInsightsReport('');

    const playerFilter = chessComUser.trim().toLowerCase();
    const gameSummaries = scannedGames.slice(0, 20).map((g, idx) => {
      const userColor =
        playerFilter && g.black.toLowerCase() === playerFilter
          ? 'b'
          : playerFilter && g.white.toLowerCase() === playerFilter
          ? 'w'
          : null;

      const notableMistakes = g.analysis
        .filter(m => m.classification !== 'good' && (!userColor || m.color === userColor))
        .map(
          m =>
            `Move ${m.moveNumber} (${m.color === 'w' ? 'White' : 'Black'}): played ${m.playedSan} instead of ${m.bestSan} [-${m.cpLoss}]`
        )
        .join('; ');

      const openingMoves = g.moves
        .slice(0, 12)
        .map((m, i) => (i % 2 === 0 ? `${Math.floor(i / 2) + 1}.${m.san}` : m.san))
        .join(' ');

      return `Game ${idx + 1}: ${g.white} vs ${g.black} (${g.result})\nOpening: ${openingMoves}\nMistakes: ${
        notableMistakes || 'Clean game'
      }`;
    }).join('\n\n');

    const questionBlock =
      useCustom && customQuestion.trim()
        ? `Answer this specific question from the student based on their games:\n"${customQuestion.trim()}"`
        : `Provide a structured coaching assessment across these ${scannedGames.length} games:
1. **Recurring Strengths**: What phases, openings, or tactical habits are working well.
2. **Core Weaknesses & Blind Spots**: Specific patterns where evaluation drops (e.g., hanging pieces, premature attacks, weak king safety, opening drift).
3. **Priority Study Plan**: The 3 highest-impact habits to practice over the next two weeks, and how to visualize them during a game.`;

    const prompt = `
Student Username: ${chessComUser || 'Not specified (analyze both sides or main recurring player)'}
Total Scanned Games: ${scannedGames.length}

${gameSummaries}

${questionBlock}
    `.trim();

    try {
      const reply = await queryGeminiCoach(
        prompt,
        'You are an experienced Chess Coach reviewing a student’s recent tournament and online games. Be direct, encouraging, analytical, and concrete. Reference specific move numbers, openings, and patterns from the games provided.'
      );
      setInsightsReport(reply);
    } catch (err) {
      setInsightsReport(`Unable to generate insights: ${err.message}`);
    } finally {
      setIsInsightsLoading(false);
    }
  };

  // Current board snapshot & analysis for rendering
  const currentFrame = activeGame?.timeline?.[currentPly] || {
    board: createInitialBoard(),
    turn: 'w',
    lastMove: null
  };
  const currentMoveEval = activeGame?.analysis?.[currentPly - 1] || null;

  // Filtered games for left sidebar
  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return games;
    return games.filter(
      g =>
        g.white.toLowerCase().includes(q) ||
        g.black.toLowerCase().includes(q) ||
        g.event.toLowerCase().includes(q)
    );
  }, [games, searchQuery]);

  // Aggregate stats for Insights Mode
  const aggregateStats = useMemo(() => {
    const scanned = games.filter(g => Array.isArray(g.analysis));
    let blunders = 0;
    let mistakes = 0;
    let openingErrors = 0;
    let middleErrors = 0;
    let endErrors = 0;

    scanned.forEach(g => {
      g.analysis.forEach(m => {
        if (m.classification === 'blunder') blunders++;
        if (m.classification === 'mistake') mistakes++;
        if (m.classification === 'blunder' || m.classification === 'mistake') {
          if (m.moveNumber <= 10) openingErrors++;
          else if (m.moveNumber <= 25) middleErrors++;
          else endErrors++;
        }
      });
    });

    let weakestPhase = 'Scan games to detect';
    if (blunders + mistakes > 0) {
      const maxErr = Math.max(openingErrors, middleErrors, endErrors);
      if (maxErr === openingErrors) weakestPhase = 'Opening (Moves 1–10)';
      else if (maxErr === middleErrors) weakestPhase = 'Middlegame (Moves 11–25)';
      else weakestPhase = 'Endgame (Moves 26+)';
    }

    return {
      totalGames: games.length,
      scannedCount: scanned.length,
      blunders,
      mistakes,
      weakestPhase
    };
  }, [games]);

  // Helper to convert square name to SVG arrow coordinates
  const getSquareCenter = (sq) => {
    const { row, col } = sqToCoords(sq);
    const r = flipped ? 7 - row : row;
    const c = flipped ? 7 - col : col;
    return { x: c * 100 + 50, y: r * 100 + 50 };
  };

  return (
    <div className="min-h-screen bg-[#F5F2EB] text-[#1F1E1B] flex flex-col font-sans selection:bg-[#769656]/20">
      {/* Top Editorial Header */}
      <header className="bg-[#FAF8F4] border-b border-[#E2DDD2] px-4 sm:px-6 py-3 sticky top-0 z-30">
        <div className="max-w-[1520px] mx-auto flex flex-wrap items-center justify-between gap-3">
          {/* Brand Title */}
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#2C3E2D] text-[#FAF8F4] flex items-center justify-center font-serif text-xl font-bold shadow-sm">
              ♞
            </div>
            <div>
              <h1 className="font-serif font-bold text-lg tracking-tight text-[#1F1E1B] leading-none">
                ChessHelper
              </h1>
              <p className="text-xs text-[#6B675E] mt-1">
                Personal Game Review & Visual Coaching
              </p>
            </div>
          </div>

          {/* Primary View Switcher */}
          <nav className="flex items-center bg-[#EBE6DC] p-1 rounded-lg border border-[#DDD6C8]">
            <button
              onClick={() => setActiveTab('board')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold transition ${
                activeTab === 'board'
                  ? 'bg-[#FAF8F4] text-[#1F1E1B] shadow-sm'
                  : 'text-[#6B675E] hover:text-[#1F1E1B]'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Board Analysis</span>
            </button>
            <button
              onClick={() => setActiveTab('insights')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold transition ${
                activeTab === 'insights'
                  ? 'bg-[#FAF8F4] text-[#1F1E1B] shadow-sm'
                  : 'text-[#6B675E] hover:text-[#1F1E1B]'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Long-Term Insights</span>
              <span className="ml-1 px-1.5 py-0.5 text-[10px] rounded bg-[#2C3E2D] text-white">
                {aggregateStats.scannedCount}/{aggregateStats.totalGames}
              </span>
            </button>
          </nav>

          {/* Actions: Import Games & API/Firebase Settings */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowImportModal(true)}
              className="flex items-center gap-1.5 bg-[#2C3E2D] hover:bg-[#223123] text-[#FAF8F4] px-3.5 py-2 rounded-lg text-xs font-semibold shadow-sm transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Import Games</span>
            </button>
            <button
              onClick={() => setShowSettingsModal(true)}
              className="flex items-center gap-1.5 bg-[#FAF8F4] hover:bg-[#EFECE4] text-[#1F1E1B] border border-[#D8D1C3] px-3 py-2 rounded-lg text-xs font-semibold transition"
              title="Configure Gemini API Key or Firebase Endpoint"
            >
              <Settings className="w-3.5 h-3.5 text-[#5C584F]" />
              <span className="hidden sm:inline">API & Backend</span>
            </button>
          </div>
        </div>
      </header>

      {/* Notification Banner */}
      {notice && (
        <div
          className={`px-4 py-2 text-xs font-medium text-center border-b ${
            notice.type === 'error'
              ? 'bg-[#FDECEC] text-[#8E2424] border-[#F5C6C6]'
              : 'bg-[#E9F2EA] text-[#234927] border-[#C5DEC8]'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* ==================================================================== */}
      {/* VIEW 1: BOARD & MOVE-BY-MOVE ANALYSIS                                */}
      {/* ==================================================================== */}
      {activeTab === 'board' && (
        <main className="flex-1 max-w-[1520px] w-full mx-auto p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT COLUMN: Choosable Games List (3 cols) */}
          <aside className="lg:col-span-3 bg-[#FAF8F4] border border-[#E2DDD2] rounded-xl overflow-hidden flex flex-col max-h-[calc(100vh-7rem)] shadow-sm">
            <div className="p-3.5 border-b border-[#E2DDD2] space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-[#5C584F]">
                  Games Library ({games.length})
                </span>
                <button
                  onClick={handleScanAllGames}
                  className="text-xs font-semibold text-[#2C3E2D] hover:underline"
                >
                  Scan All
                </button>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#8A857A] absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  placeholder="Filter player or event..."
                  className="w-full bg-[#F5F2EB] border border-[#DDD6C8] rounded-lg pl-8 pr-3 py-1.5 text-xs text-[#1F1E1B] placeholder-[#8A857A] focus:outline-none focus:border-[#2C3E2D]"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
              {filteredGames.map(game => {
                const isSelected = activeGame?.id === game.id;
                const blunderCount = game.analysis
                  ? game.analysis.filter(m => m.classification === 'blunder').length
                  : null;

                return (
                  <button
                    key={game.id}
                    onClick={() => handleSelectGame(game)}
                    className={`w-full text-left p-3 rounded-lg border transition ${
                      isSelected
                        ? 'bg-[#EFECE4] border-[#2C3E2D] shadow-xs'
                        : 'bg-[#FAF8F4] border-transparent hover:bg-[#F3EFE6]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] text-[#6B675E] mb-1">
                      <span className="truncate max-w-[145px]">{game.event}</span>
                      <span className="font-mono font-bold px-1.5 py-0.5 rounded bg-[#E6E1D6] text-[#1F1E1B]">
                        {game.result}
                      </span>
                    </div>
                    <div className="text-xs font-semibold text-[#1F1E1B] truncate">
                      ○ {game.white}
                    </div>
                    <div className="text-xs font-semibold text-[#3B3934] truncate">
                      ● {game.black}
                    </div>
                    <div className="mt-2 pt-1.5 border-t border-[#E8E3D9] flex items-center justify-between text-[11px]">
                      <span className="text-[#6B675E]">
                        {Math.ceil(game.moves.length / 2)} moves
                      </span>
                      {game.analysis ? (
                        <span className="text-[#2C3E2D] font-semibold">
                          Reviewed • {blunderCount} {blunderCount === 1 ? 'blunder' : 'blunders'}
                        </span>
                      ) : (
                        <span className="text-[#8A857A]">Unreviewed</span>
                      )}
                    </div>
                  </button>
                );
              })}

              {filteredGames.length === 0 && (
                <div className="p-6 text-center text-xs text-[#6B675E]">
                  No games match your filter. Click <strong>Import Games</strong> to fetch from Chess.com.
                </div>
              )}
            </div>
          </aside>

          {/* CENTER COLUMN: Tournament Chessboard & Controls (5 cols) */}
          <section className="lg:col-span-5 flex flex-col items-center">
            {/* Top Player Plate */}
            <div className="w-full max-w-[520px] bg-[#FAF8F4] border border-[#E2DDD2] border-b-0 rounded-t-xl px-4 py-2.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-[#2B2A27] inline-block" />
                <span className="text-sm font-semibold text-[#1F1E1B]">
                  {flipped ? activeGame?.white || 'White' : activeGame?.black || 'Black'}
                </span>
              </div>
              <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-[#EBE6DC] text-[#1F1E1B]">
                {currentMoveEval
                  ? currentMoveEval.evalScore > 0
                    ? `+${currentMoveEval.evalScore.toFixed(1)}`
                    : currentMoveEval.evalScore.toFixed(1)
                  : '0.0'}
              </span>
            </div>

            {/* Board + Evaluation Gauge */}
            <div className="w-full max-w-[520px] flex border-x border-[#E2DDD2] bg-[#FAF8F4]">
              {/* Classic Vertical Eval Bar */}
              <div className="w-3.5 bg-[#2B2A27] flex flex-col justify-end border-r border-[#D6CFC2]">
                <div
                  className="w-full bg-[#FAF8F4] transition-all duration-300"
                  style={{
                    height: `${Math.max(
                      6,
                      Math.min(94, 50 + (currentMoveEval ? currentMoveEval.evalScore : 0) * 5)
                    )}%`
                  }}
                />
              </div>

              {/* 8x8 Board Squares + SVG Move Arrows */}
              <div className="relative flex-1 aspect-square select-none">
                <div className="grid grid-cols-8 grid-rows-8 w-full h-full">
                  {Array.from({ length: 64 }).map((_, idx) => {
                    const r = Math.floor(idx / 8);
                    const c = idx % 8;
                    const row = flipped ? 7 - r : r;
                    const col = flipped ? 7 - c : c;
                    const isLight = (row + col) % 2 === 0;
                    const sqName = coordsToSq(row, col);
                    const piece = currentFrame.board[row][col];

                    const isLastFrom = currentFrame.lastMove?.from === sqName;
                    const isLastTo = currentFrame.lastMove?.to === sqName;

                    let bgClass = isLight ? 'bg-[#EEEED2]' : 'bg-[#769656]';
                    if (isLastFrom || isLastTo) {
                      if (currentMoveEval?.classification === 'blunder') {
                        bgClass = isLight ? 'bg-[#F4B4B4]' : 'bg-[#C85A5A]';
                      } else {
                        bgClass = isLight ? 'bg-[#F6F682]' : 'bg-[#BACA2B]';
                      }
                    }

                    return (
                      <div
                        key={sqName}
                        className={`relative flex items-center justify-center ${bgClass}`}
                      >
                        {c === 0 && (
                          <span
                            className={`absolute top-0.5 left-1 text-[10px] font-bold ${
                              isLight ? 'text-[#769656]' : 'text-[#EEEED2]'
                            }`}
                          >
                            {8 - row}
                          </span>
                        )}
                        {r === 7 && (
                          <span
                            className={`absolute bottom-0.5 right-1 text-[10px] font-bold ${
                              isLight ? 'text-[#769656]' : 'text-[#EEEED2]'
                            }`}
                          >
                            {String.fromCharCode(97 + col)}
                          </span>
                        )}
                        {piece && (
                          <img
                            src={PIECE_SVGS[`${piece.color}${piece.type.toUpperCase()}`]}
                            alt={`${piece.color}${piece.type}`}
                            className="w-[82%] h-[82%] pointer-events-none"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* SVG Arrows for Played Mistake (Amber/Red) & Engine Best Move (Forest Green) */}
                <svg
                  viewBox="0 0 800 800"
                  className="absolute inset-0 w-full h-full pointer-events-none z-10"
                >
                  <defs>
                    <marker
                      id="arrow-best"
                      markerWidth="4"
                      markerHeight="4"
                      refX="2.4"
                      refY="2"
                      orient="auto"
                    >
                      <polygon points="0 0, 4 2, 0 4" fill="#1E5631" />
                    </marker>
                    <marker
                      id="arrow-mistake"
                      markerWidth="4"
                      markerHeight="4"
                      refX="2.4"
                      refY="2"
                      orient="auto"
                    >
                      <polygon points="0 0, 4 2, 0 4" fill="#B8332A" />
                    </marker>
                  </defs>

                  {currentMoveEval &&
                    currentMoveEval.classification !== 'good' &&
                    currentMoveEval.playedFrom &&
                    currentMoveEval.playedTo && (() => {
                      const s = getSquareCenter(currentMoveEval.playedFrom);
                      const e = getSquareCenter(currentMoveEval.playedTo);
                      return (
                        <line
                          x1={s.x}
                          y1={s.y}
                          x2={e.x}
                          y2={e.y}
                          stroke="rgba(184, 51, 42, 0.85)"
                          strokeWidth="16"
                          strokeLinecap="round"
                          markerEnd="url(#arrow-mistake)"
                        />
                      );
                    })()}

                  {currentMoveEval &&
                    currentMoveEval.bestFrom &&
                    currentMoveEval.bestTo &&
                    (currentMoveEval.bestFrom !== currentMoveEval.playedFrom ||
                      currentMoveEval.bestTo !== currentMoveEval.playedTo) && (() => {
                      const s = getSquareCenter(currentMoveEval.bestFrom);
                      const e = getSquareCenter(currentMoveEval.bestTo);
                      return (
                        <line
                          x1={s.x}
                          y1={s.y}
                          x2={e.x}
                          y2={e.y}
                          stroke="rgba(30, 86, 49, 0.9)"
                          strokeWidth="16"
                          strokeLinecap="round"
                          markerEnd="url(#arrow-best)"
                        />
                      );
                    })()}
                </svg>
              </div>
            </div>

            {/* Bottom Player Plate */}
            <div className="w-full max-w-[520px] bg-[#FAF8F4] border border-[#E2DDD2] border-t-0 rounded-b-xl px-4 py-2.5 flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-white border border-[#9E988C] inline-block" />
                <span className="text-sm font-semibold text-[#1F1E1B]">
                  {flipped ? activeGame?.black || 'Black' : activeGame?.white || 'White'}
                </span>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-[#5C584F]">
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#B8332A]" /> Played
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-[#1E5631]" /> Best Move
                </span>
              </div>
            </div>

            {/* Board Playback Controls */}
            <div className="w-full max-w-[520px] grid grid-cols-5 gap-2 bg-[#FAF8F4] p-2 rounded-xl border border-[#E2DDD2] shadow-xs">
              <button
                onClick={() => setCurrentPly(0)}
                className="p-2 rounded-lg hover:bg-[#EFECE4] flex justify-center items-center text-[#1F1E1B] transition"
                title="Start of Game"
              >
                <ChevronsLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => setCurrentPly(p => Math.max(0, p - 1))}
                className="p-2 rounded-lg hover:bg-[#EFECE4] flex justify-center items-center text-[#1F1E1B] transition"
                title="Previous Move (Left Arrow)"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                onClick={() => setFlipped(f => !f)}
                className="p-2 rounded-lg hover:bg-[#EFECE4] flex justify-center items-center text-[#1F1E1B] transition"
                title="Flip Board"
              >
                <RotateCw className="w-4 h-4" />
              </button>
              <button
                onClick={() =>
                  setCurrentPly(p => Math.min(activeGame?.moves.length || 0, p + 1))
                }
                className="p-2 rounded-lg hover:bg-[#EFECE4] flex justify-center items-center text-[#1F1E1B] transition"
                title="Next Move (Right Arrow)"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                onClick={() => setCurrentPly(activeGame?.moves.length || 0)}
                className="p-2 rounded-lg hover:bg-[#EFECE4] flex justify-center items-center text-[#1F1E1B] transition"
                title="End of Game"
              >
                <ChevronsRight className="w-4 h-4" />
              </button>
            </div>
          </section>

          {/* RIGHT COLUMN: Move-by-Move Notation & Gemini Coach (4 cols) */}
          <section className="lg:col-span-4 flex flex-col gap-4 max-h-[calc(100vh-7rem)]">
            {/* Move-by-Move Review Card */}
            <div className="bg-[#FAF8F4] border border-[#E2DDD2] rounded-xl flex flex-col h-[310px] overflow-hidden shadow-sm">
              <div className="px-4 py-3 border-b border-[#E2DDD2] flex items-center justify-between">
                <div>
                  <h2 className="text-xs font-bold uppercase tracking-wider text-[#5C584F]">
                    Move-by-Move Review
                  </h2>
                </div>
                <button
                  onClick={() => handleScanGame(activeGame?.id)}
                  className="flex items-center gap-1.5 bg-[#2C3E2D] hover:bg-[#223123] text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition"
                >
                  <Play className="w-3 h-3" />
                  <span>{activeGame?.analysis ? 'Re-scan Moves' : 'Analyze Moves'}</span>
                </button>
              </div>

              {/* Best Move Callout Strip when a Mistake/Blunder is selected */}
              {currentMoveEval && (
                <div
                  className={`px-4 py-2 text-xs border-b border-[#E2DDD2] flex items-center justify-between ${
                    currentMoveEval.classification === 'blunder'
                      ? 'bg-[#FDECEC] text-[#8E2424]'
                      : currentMoveEval.classification === 'mistake'
                      ? 'bg-[#FEF6E7] text-[#8A5314]'
                      : 'bg-[#F2EFE8] text-[#3B3934]'
                  }`}
                >
                  <span>
                    Played <strong>{currentMoveEval.playedSan}</strong> (
                    {currentMoveEval.classification})
                  </span>
                  <span>
                    Best: <strong className="font-mono">{currentMoveEval.bestSan}</strong>
                  </span>
                </div>
              )}

              {/* Two-Column Notation List */}
              <div className="flex-1 overflow-y-auto p-3 grid grid-cols-2 gap-x-2 gap-y-1 content-start font-mono text-xs">
                {activeGame &&
                  Array.from({ length: Math.ceil(activeGame.moves.length / 2) }).map(
                    (_, pairIdx) => {
                      const wIdx = pairIdx * 2;
                      const bIdx = pairIdx * 2 + 1;
                      const wMove = activeGame.moves[wIdx];
                      const bMove = activeGame.moves[bIdx];
                      const wEval = activeGame.analysis?.[wIdx];
                      const bEval = activeGame.analysis?.[bIdx];

                      return (
                        <React.Fragment key={pairIdx}>
                          <button
                            onClick={() => setCurrentPly(wIdx + 1)}
                            className={`flex items-center justify-between px-2.5 py-1.5 rounded text-left transition ${
                              currentPly === wIdx + 1
                                ? 'bg-[#2C3E2D] text-white font-bold'
                                : 'hover:bg-[#EFECE4] text-[#1F1E1B]'
                            }`}
                          >
                            <span>
                              <span className="opacity-50 mr-1.5">{pairIdx + 1}.</span>
                              {wMove.san}
                            </span>
                            {wEval?.classification === 'blunder' && (
                              <span className="text-[10px] font-bold text-[#B8332A] bg-[#FDECEC] px-1 rounded">
                                ??
                              </span>
                            )}
                            {wEval?.classification === 'mistake' && (
                              <span className="text-[10px] font-bold text-[#9A5B13] bg-[#FEF6E7] px-1 rounded">
                                ?
                              </span>
                            )}
                          </button>

                          {bMove ? (
                            <button
                              onClick={() => setCurrentPly(bIdx + 1)}
                              className={`flex items-center justify-between px-2.5 py-1.5 rounded text-left transition ${
                                currentPly === bIdx + 1
                                  ? 'bg-[#2C3E2D] text-white font-bold'
                                  : 'hover:bg-[#EFECE4] text-[#1F1E1B]'
                              }`}
                            >
                              <span>{bMove.san}</span>
                              {bEval?.classification === 'blunder' && (
                                <span className="text-[10px] font-bold text-[#B8332A] bg-[#FDECEC] px-1 rounded">
                                  ??
                                </span>
                              )}
                              {bEval?.classification === 'mistake' && (
                                <span className="text-[10px] font-bold text-[#9A5B13] bg-[#FEF6E7] px-1 rounded">
                                  ?
                                </span>
                              )}
                            </button>
                          ) : (
                            <div />
                          )}
                        </React.Fragment>
                      );
                    }
                  )}
              </div>
            </div>

            {/* Gemini Coach Commentary Card */}
            <div className="bg-[#FAF8F4] border border-[#E2DDD2] rounded-xl flex flex-col flex-1 min-h-[260px] overflow-hidden shadow-sm">
              <div className="px-4 py-3 border-b border-[#E2DDD2] flex items-center justify-between bg-[#F3EFE6]">
                <span className="text-xs font-bold uppercase tracking-wider text-[#3B3934] flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#2C3E2D]" />
                  Coach Commentary
                </span>
                <button
                  onClick={handleExplainCurrentMove}
                  disabled={isCoachLoading}
                  className="bg-[#1F1E1B] hover:bg-[#36342F] disabled:opacity-50 text-[#FAF8F4] px-3 py-1.5 rounded-lg text-xs font-semibold transition"
                >
                  {isCoachLoading ? 'Thinking...' : 'Explain This Move'}
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 text-xs sm:text-sm text-[#2B2A27] leading-relaxed">
                {coachResponse ? (
                  <div className="whitespace-pre-line space-y-2">{coachResponse}</div>
                ) : (
                  <div className="text-xs text-[#6B675E] space-y-2">
                    <p className="font-semibold text-[#1F1E1B]">How to review visually:</p>
                    <p>
                      1. Click <strong>Analyze Moves</strong> above to highlight blunders and draw green best-move arrows on the board.
                    </p>
                    <p>
                      2. Step through any critical moment and click <strong>Explain This Move</strong> to ask Gemini why the recommended move works.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </section>
        </main>
      )}

      {/* ==================================================================== */}
      {/* VIEW 2: LONG-TERM INSIGHTS & MULTI-GAME COACHING                     */}
      {/* ==================================================================== */}
      {activeTab === 'insights' && (
        <main className="flex-1 max-w-[1360px] w-full mx-auto p-4 sm:p-6 space-y-6">
          {/* Header Card */}
          <div className="bg-[#FAF8F4] border border-[#E2DDD2] rounded-xl p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-sm">
            <div>
              <h2 className="font-serif text-xl font-bold text-[#1F1E1B]">
                Long-Term Game Insights & Study Plan
              </h2>
              <p className="text-xs text-[#6B675E] mt-1">
                Scan your imported Chess.com games so Gemini can identify recurring patterns, opening habits, and areas for improvement.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
              <input
                type="text"
                value={chessComUser}
                onChange={e => setChessComUser(e.target.value)}
                placeholder="Your Chess.com username"
                className="bg-[#F5F2EB] border border-[#D8D1C3] rounded-lg px-3 py-2 text-xs text-[#1F1E1B] focus:outline-none focus:border-[#2C3E2D]"
              />
              <button
                onClick={handleScanAllGames}
                className="bg-[#EFECE4] hover:bg-[#E4DFD3] text-[#1F1E1B] border border-[#D8D1C3] px-3.5 py-2 rounded-lg text-xs font-semibold transition"
              >
                Scan All ({aggregateStats.totalGames - aggregateStats.scannedCount} remaining)
              </button>
              <button
                onClick={() => handleGenerateInsights(false)}
                disabled={isInsightsLoading}
                className="bg-[#2C3E2D] hover:bg-[#223123] disabled:opacity-50 text-white px-4 py-2 rounded-lg text-xs font-semibold shadow-sm transition flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{isInsightsLoading ? 'Analyzing Games...' : 'Generate Full Report'}</span>
              </button>
            </div>
          </div>

          {/* Summary Metrics */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#FAF8F4] border border-[#E2DDD2] rounded-xl p-4">
              <div className="text-xs text-[#6B675E]">Games Scanned</div>
              <div className="font-serif text-2xl font-bold text-[#1F1E1B] mt-1">
                {aggregateStats.scannedCount}{' '}
                <span className="font-sans text-xs font-normal text-[#8A857A]">
                  / {aggregateStats.totalGames}
                </span>
              </div>
            </div>
            <div className="bg-[#FAF8F4] border border-[#E2DDD2] rounded-xl p-4">
              <div className="text-xs text-[#6B675E]">Major Blunders</div>
              <div className="font-serif text-2xl font-bold text-[#B8332A] mt-1">
                {aggregateStats.blunders}
              </div>
            </div>
            <div className="bg-[#FAF8F4] border border-[#E2DDD2] rounded-xl p-4">
              <div className="text-xs text-[#6B675E]">Tactical Mistakes</div>
              <div className="font-serif text-2xl font-bold text-[#9A5B13] mt-1">
                {aggregateStats.mistakes}
              </div>
            </div>
            <div className="bg-[#FAF8F4] border border-[#E2DDD2] rounded-xl p-4">
              <div className="text-xs text-[#6B675E]">Most Vulnerable Phase</div>
              <div className="font-serif text-lg font-bold text-[#2C3E2D] mt-1.5">
                {aggregateStats.weakestPhase}
              </div>
            </div>
          </div>

          {/* Coaching Report + Custom Question */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 bg-[#FAF8F4] border border-[#E2DDD2] rounded-xl p-6 min-h-[380px] shadow-sm">
              <div className="border-b border-[#E2DDD2] pb-3 mb-4 flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-[#5C584F]">
                  Coach Assessment
                </span>
              </div>
              {insightsReport ? (
                <div className="whitespace-pre-line text-sm text-[#1F1E1B] leading-relaxed">
                  {insightsReport}
                </div>
              ) : (
                <div className="py-16 text-center max-w-md mx-auto space-y-2">
                  <p className="font-serif text-base font-bold text-[#1F1E1B]">
                    No Report Generated Yet
                  </p>
                  <p className="text-xs text-[#6B675E] leading-relaxed">
                    Import your games from Chess.com, click <strong>Scan All</strong> to evaluate your moves, and click <strong>Generate Full Report</strong> for a personalized breakdown of your strengths and weaknesses.
                  </p>
                </div>
              )}
            </div>

            <div className="lg:col-span-4 bg-[#FAF8F4] border border-[#E2DDD2] rounded-xl p-5 flex flex-col justify-between shadow-sm">
              <div className="space-y-3">
                <h3 className="font-serif text-base font-bold text-[#1F1E1B]">
                  Ask Your Coach
                </h3>
                <p className="text-xs text-[#6B675E]">
                  Focus on a specific area across your scanned games:
                </p>
                <div className="space-y-2">
                  <button
                    onClick={() =>
                      setCustomQuestion(
                        'What are my top 3 recurring tactical blind spots, and what visual check should I do before moving?'
                      )
                    }
                    className="w-full text-left text-xs bg-[#F5F2EB] hover:bg-[#EBE6DC] border border-[#DDD6C8] p-2.5 rounded-lg text-[#1F1E1B] transition"
                  >
                    • Identify my top 3 tactical blind spots
                  </button>
                  <button
                    onClick={() =>
                      setCustomQuestion(
                        'Analyze my opening choices in the first 10 moves. Where am I falling behind early?'
                      )
                    }
                    className="w-full text-left text-xs bg-[#F5F2EB] hover:bg-[#EBE6DC] border border-[#DDD6C8] p-2.5 rounded-lg text-[#1F1E1B] transition"
                  >
                    • Review my opening habits (Moves 1–10)
                  </button>
                  <button
                    onClick={() =>
                      setCustomQuestion(
                        'Give me a focused 15-minute daily visual training routine based on these exact games.'
                      )
                    }
                    className="w-full text-left text-xs bg-[#F5F2EB] hover:bg-[#EBE6DC] border border-[#DDD6C8] p-2.5 rounded-lg text-[#1F1E1B] transition"
                  >
                    • Build a 15-minute daily training routine
                  </button>
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-[#E2DDD2] space-y-2.5">
                <textarea
                  rows={3}
                  value={customQuestion}
                  onChange={e => setCustomQuestion(e.target.value)}
                  placeholder="Ask a specific question about your play..."
                  className="w-full bg-[#F5F2EB] border border-[#D8D1C3] rounded-lg p-2.5 text-xs text-[#1F1E1B] focus:outline-none focus:border-[#2C3E2D]"
                />
                <button
                  onClick={() => handleGenerateInsights(true)}
                  disabled={isInsightsLoading}
                  className="w-full py-2.5 bg-[#1F1E1B] hover:bg-[#36342F] disabled:opacity-50 text-white rounded-lg text-xs font-semibold transition"
                >
                  Ask About My Games
                </button>
              </div>
            </div>
          </div>
        </main>
      )}

      {/* ==================================================================== */}
      {/* MODAL 1: IMPORT GAMES (CHESS.COM USERNAME + BULK PGN)                */}
      {/* ==================================================================== */}
      {showImportModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-[#FAF8F4] border border-[#D8D1C3] rounded-2xl max-w-xl w-full p-6 shadow-xl">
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

            {/* Chess.com Public Username API */}
            <div className="bg-[#F2EFE8] border border-[#DDD6C8] rounded-xl p-4 mb-5">
              <label className="block text-xs font-bold uppercase tracking-wider text-[#2C3E2D] mb-2">
                Fetch via Chess.com Username
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={chessComUser}
                  onChange={e => setChessComUser(e.target.value)}
                  placeholder="e.g. MagnusCarlsen"
                  className="flex-1 bg-[#FAF8F4] border border-[#D8D1C3] rounded-lg px-3 py-2 text-xs text-[#1F1E1B] focus:outline-none focus:border-[#2C3E2D]"
                />
                <select
                  value={importLimit}
                  onChange={e => setImportLimit(Number(e.target.value))}
                  className="bg-[#FAF8F4] border border-[#D8D1C3] rounded-lg px-3 py-2 text-xs text-[#1F1E1B]"
                >
                  <option value={10}>Last 10 Games</option>
                  <option value={20}>Last 20 Games</option>
                  <option value={40}>Last 40 Games</option>
                </select>
                <button
                  onClick={handleFetchChessCom}
                  disabled={isFetchingChessCom}
                  className="bg-[#2C3E2D] hover:bg-[#223123] disabled:opacity-50 text-white px-4 py-2 rounded-lg text-xs font-semibold transition"
                >
                  {isFetchingChessCom ? 'Fetching...' : 'Fetch Games'}
                </button>
              </div>
            </div>

            {/* Bulk PGN Paste */}
            <div>
              <label className="block text-xs font-semibold text-[#3B3934] mb-1.5">
                Or Paste PGNs Directly (Single or Multiple Games)
              </label>
              <textarea
                rows={6}
                value={bulkPgnText}
                onChange={e => setBulkPgnText(e.target.value)}
                placeholder='[Event "Live Chess"]&#10;[White "Player1"]&#10;[Black "Player2"]&#10;&#10;1. e4 e5 2. Nf3 Nc6...'
                className="w-full bg-[#F5F2EB] border border-[#D8D1C3] rounded-xl p-3 font-mono text-xs text-[#1F1E1B] focus:outline-none focus:border-[#2C3E2D]"
              />
            </div>

            <div className="flex justify-end gap-2 mt-4">
              <button
                onClick={() => setShowImportModal(false)}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-[#6B675E] hover:bg-[#EFECE4]"
              >
                Cancel
              </button>
              <button
                onClick={handleImportBulkPgn}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#1F1E1B] hover:bg-[#36342F] text-white"
              >
                Load Pasted PGNs
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* MODAL 2: GEMINI API & FIREBASE BACKEND SETTINGS                      */}
      {/* ==================================================================== */}
      {showSettingsModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-[#FAF8F4] border border-[#D8D1C3] rounded-2xl max-w-lg w-full p-6 shadow-xl">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-serif text-lg font-bold text-[#1F1E1B]">
                Gemini & Firebase Connection
              </h3>
              <button
                onClick={() => setShowSettingsModal(false)}
                className="text-[#6B675E] hover:text-[#1F1E1B]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-[#6B675E] mb-4 leading-relaxed">
              When hosting on GitHub, connect either your <strong>Firebase Cloud Function URL</strong> (recommended so your secret stays on Firebase) or paste a personal <strong>Gemini API Key</strong> for direct browser use.
            </p>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#1F1E1B] mb-1">
                  Option A: Firebase Cloud Function URL (Recommended)
                </label>
                <input
                  type="text"
                  value={firebaseEndpoint}
                  onChange={e => setFirebaseEndpoint(e.target.value)}
                  placeholder="https://us-central1-your-project.cloudfunctions.net/analyzeChess"
                  className="w-full bg-[#F5F2EB] border border-[#D8D1C3] rounded-lg px-3 py-2 font-mono text-xs text-[#1F1E1B]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1F1E1B] mb-1">
                  Option B: Direct Gemini API Key
                </label>
                <input
                  type="password"
                  value={geminiKey}
                  onChange={e => setGeminiKey(e.target.value)}
                  placeholder="AIzaSy..."
                  className="w-full bg-[#F5F2EB] border border-[#D8D1C3] rounded-lg px-3 py-2 font-mono text-xs text-[#1F1E1B]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 mt-5">
              <button
                onClick={() => {
                  setShowSettingsModal(false);
                  notify('Connection settings updated.');
                }}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#2C3E2D] hover:bg-[#223123] text-white"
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
