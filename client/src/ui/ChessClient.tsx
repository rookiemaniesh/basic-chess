import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import { Chess } from 'chess.js';

type Role = 'w' | 'b' | 'spectator';

const SOCKET_URL = 'http://localhost:3000';

export function ChessClient(): JSX.Element {
  const [role, setRole] = useState<Role>('spectator');
  const [fen, setFen] = useState<string>(new Chess().fen());
  const [turn, setTurn] = useState<'w' | 'b'>('w');
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const chess = useMemo(() => new Chess(fen), [fen]);
  const [selection, setSelection] = useState<{ from?: string }>({});
  const [legalTargets, setLegalTargets] = useState<string[]>([]);

  useEffect(() => {
    const socket = io(SOCKET_URL, { transports: ['websocket'] });
    socketRef.current = socket;

    socket.on('connect', () => {
      // connected
    });

    socket.on('playerRole', (r: 'w' | 'b') => {
      setRole(r);
    });

    socket.on('spectatorRole', () => setRole('spectator'));

    socket.on('move', (mv: { from: string; to: string }) => {
      setLastMove({ from: mv.from, to: mv.to });
    });

    socket.on('boardState', (serverFen: string) => {
      setFen(serverFen);
      const t = new Chess(serverFen).turn();
      setTurn(t as 'w' | 'b');
      // Clear selections after any update
      setSelection({});
      setLegalTargets([]);
    });

    return () => {
      socket.disconnect();
    };
  }, []);

  function onAttemptMove(from: string | undefined, to: string) {
    if (!from) return { from: to } as { from?: string };
    const move = { from, to, promotion: 'q' as const };
    // validate locally before sending
    const local = new Chess(fen);
    const result = local.move(move as any);
    if (!result) return {} as { from?: string };
    // enforce turn & role match
    if ((turn === 'w' && role !== 'w') || (turn === 'b' && role !== 'b')) return {};
    socketRef.current?.emit('move', move);
    return {} as { from?: string };
  }

  const flipped = role === 'b';
  const board = chess.board();

  const files = ['a','b','c','d','e','f','g','h'];
  const ranks = ['8','7','6','5','4','3','2','1'];

  function handleCellClick(fileIdx: number, rankIdx: number) {
    const f = flipped ? 7 - fileIdx : fileIdx;
    const r = flipped ? rankIdx : 7 - rankIdx;
    const square = `${files[f]}${ranks[r]}`;
    // If no selection yet, and piece belongs to player, select and compute moves
    if (!selection.from) {
      const piece = chess.get(square as any);
      if (!piece) return;
      if ((piece.color === 'w' && role !== 'w') || (piece.color === 'b' && role !== 'b')) return;
      const moves = chess.moves({ square: square as any, verbose: true }) as any[];
      setSelection({ from: square });
      setLegalTargets(moves.map((m: any) => m.to));
      return;
    }
    // Attempt move from selected square
    const next = onAttemptMove(selection.from, square);
    setSelection(next);
    setLegalTargets(next.from ? legalTargets : []);
  }

  const handleDragStart = useCallback((square: string, e?: React.DragEvent) => {
    const piece = chess.get(square as any);
    if (!piece) return false;
    if ((piece.color === 'w' && role !== 'w') || (piece.color === 'b' && role !== 'b')) return false;
    const moves = chess.moves({ square: square as any, verbose: true }) as any[];
    setSelection({ from: square });
    setLegalTargets(moves.map((m: any) => m.to));
    if (e && e.dataTransfer) {
      e.dataTransfer.setData('text/plain', square);
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.dropEffect = 'move';
    }
    return true;
  }, [chess, role]);

  const onDropOnSquare = useCallback((square: string, e?: React.DragEvent) => {
    const fromViaData = e?.dataTransfer?.getData('text/plain');
    const from = fromViaData || selection.from;
    const next = onAttemptMove(from, square);
    setSelection(next);
    setLegalTargets(next.from ? legalTargets : []);
  }, [selection, legalTargets, fen, role, turn]);

  function isSquareHighlight(square: string): 'legal' | 'last' | null {
    if (lastMove && (square === lastMove.from || square === lastMove.to)) return 'last';
    if (selection.from && legalTargets.includes(square)) return 'legal';
    return null;
  }

  return (
    <div className={flipped ? 'flipped' : ''}>
      <div className="text-center mb-4">
        <div className="text-sm">Role: {role}</div>
        <div className="text-sm">Turn: {turn === 'w' ? 'White' : 'Black'}</div>
      </div>
      <div
        className="grid"
        style={{ gridTemplateColumns: 'repeat(8, 50px)', gridTemplateRows: 'repeat(8, 50px)' }}
      >
        {Array.from({ length: 8 }).map((_, r) => (
          Array.from({ length: 8 }).map((_, f) => {
            const displayR = flipped ? r : 7 - r;
            const displayF = flipped ? 7 - f : f;
            const squareObj = board[displayR][displayF];
            const isDark = (r + f) % 2 === 1;
            let symbol = '';
            if (squareObj) {
              const isWhite = squareObj.color === 'w';
              const map: Record<string, string> = {
                p: '♟', r: '♜', n: '♞', b: '♝', q: '♛', k: '♚',
                P: '♙', R: '♖', N: '♘', B: '♗', Q: '♕', K: '♔',
              };
              const key = isWhite ? squareObj.type.toUpperCase() : squareObj.type.toLowerCase();
              symbol = map[key];
            }
            const algebraic = (() => {
              const fIdx = flipped ? 7 - f : f;
              const rIdx = flipped ? r : 7 - r;
              return `${files[fIdx]}${ranks[rIdx]}`;
            })();
            const highlight = isSquareHighlight(algebraic);
            return (
              <div
                key={`${r}-${f}`}
                onClick={() => handleCellClick(f, r)}
                onDragOver={(e) => {
                  e.preventDefault();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  onDropOnSquare(algebraic, e);
                }}
                className={`relative flex items-center justify-center ${isDark ? 'bg-[#b58863]' : 'bg-[#f0d9b5]'} ${highlight === 'last' ? 'outline outline-2 outline-yellow-400' : ''}`}
              >
                {highlight === 'legal' && (
                  <span className="absolute w-3 h-3 rounded-full bg-emerald-500 opacity-70" />
                )}
                {symbol && (
                  <span
                    draggable
                    onDragStart={(e) => {
                      const ok = handleDragStart(algebraic, e);
                      if (!ok) e.preventDefault();
                    }}
                    onDragEnd={() => {
                      // Clear selection if no move was made
                      setSelection({});
                      setLegalTargets([]);
                    }}
                    className={squareObj ? (squareObj.color === 'w' ? 'text-white drop-shadow' : 'text-black') : ''}
                    style={{ fontSize: 32 }}
                  >
                    {symbol}
                  </span>
                )}
              </div>
            );
          })
        ))}
      </div>
    </div>
  );
}


