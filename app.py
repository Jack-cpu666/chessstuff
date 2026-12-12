import os
import random
import shutil
import threading
from collections import OrderedDict
from contextlib import contextmanager

import chess
import chess.engine
from flask import Flask, jsonify, request, send_from_directory

app = Flask(__name__, static_folder="static")
app.config["MAX_CONTENT_LENGTH"] = 32768
ENGINE = os.environ.get("STOCKFISH_PATH") or shutil.which("stockfish") or "/usr/games/stockfish"
SLOTS = threading.BoundedSemaphore(2)
ANALYSIS_CACHE = OrderedDict()
CACHE_LOCK = threading.Lock()
CACHE_LIMIT = 128
LEVELS = {"starter": (0, 3), "beginner": (2, 5), "improving": (5, 8), "challenge": (9, 10)}
PIECES = {"p":"pawn","n":"knight","b":"bishop","r":"rook","q":"queen","k":"king"}
BOOK = {
    "": ("Starting position", ["e4","d4","Nf3","c4"]),
    "e4": ("King's Pawn", ["e5","c5","e6","c6"]),
    "d4": ("Queen's Pawn", ["d5","Nf6"]),
    "e4 e5": ("Open Game", ["Nf3","Bc4","Nc3"]),
    "e4 e5 Nf3": ("Open Game", ["Nc6","Nf6"]),
    "e4 e5 Nf3 Nc6": ("Open Game", ["Bc4","Bb5","d4"]),
    "e4 e5 Nf3 Nc6 Bc4": ("Italian Game", ["Bc5","Nf6"]),
    "e4 e5 Nf3 Nc6 Bb5": ("Ruy Lopez", ["a6","Nf6"]),
    "e4 c5": ("Sicilian Defense", ["Nf3","Nc3","c3"]),
    "e4 e6": ("French Defense", ["d4"]),
    "e4 c6": ("Caro-Kann Defense", ["d4"]),
    "d4 d5": ("Queen's Pawn Game", ["c4","Nf3","Bf4"]),
    "d4 d5 c4": ("Queen's Gambit", ["e6","dxc4","c6"]),
    "d4 Nf6": ("Indian Game", ["c4","Nf3"]),
    "Nf3": ("Réti Opening", ["d5","Nf6"]),
    "c4": ("English Opening", ["e5","c5","Nf6"]),
}

class Busy(Exception):
    pass

@contextmanager
def engine_session():
    if not SLOTS.acquire(timeout=3):
        raise Busy()
    engine = None
    try:
        engine = chess.engine.SimpleEngine.popen_uci(ENGINE, timeout=8)
        engine.configure({"Threads": 1, "Hash": 16})
        yield engine
    finally:
        try:
            if engine is not None:
                try:
                    engine.quit()
                except (chess.engine.EngineError, TimeoutError, OSError):
                    engine.close()
        finally:
            SLOTS.release()

def replay(moves):
    if not isinstance(moves, list) or len(moves) > 400:
        raise ValueError("Invalid game history.")
    board = chess.Board()
    for uci in moves:
        if not isinstance(uci, str) or len(uci) not in (4,5) or board.is_game_over(claim_draw=True):
            raise ValueError("Invalid game history.")
        move = chess.Move.from_uci(uci)
        if move not in board.legal_moves:
            raise ValueError("Illegal move in game history.")
        board.push(move)
    return board

def history_san(board):
    temp = chess.Board()
    result = []
    for move in board.move_stack:
        result.append(temp.san(move))
        temp.push(move)
    return result

def opening(board):
    sans = history_san(board)
    for i in range(min(len(sans), 5), -1, -1):
        key = " ".join(sans[:i])
        if key in BOOK:
            name, candidates = BOOK[key]
            return {"name":name, "moves":candidates if i == len(sans) else []}
    return {"name":"Independent play", "moves":[]}

def move_details(board, move):
    piece = board.piece_at(move.from_square)
    return {"uci":move.uci(), "san":board.san(move), "from":chess.square_name(move.from_square),
            "to":chess.square_name(move.to_square), "promotion":chess.piece_symbol(move.promotion) if move.promotion else None,
            "piece":PIECES[piece.symbol().lower()], "capture":board.is_capture(move), "check":board.gives_check(move)}

def position(board):
    outcome = board.outcome(claim_draw=True)
    pieces = {chess.square_name(sq):p.symbol() for sq,p in board.piece_map().items()}
    moves = [] if outcome else [move_details(board,m) for m in board.legal_moves]
    return {"fen":board.fen(), "turn":"white" if board.turn else "black", "pieces":pieces,
            "history":[m.uci() for m in board.move_stack], "san":history_san(board), "legal":moves,
            "check":chess.square_name(board.king(board.turn)) if board.is_check() else None,
            "result":outcome.result() if outcome else None,
            "reason":outcome.termination.name.replace("_"," ").lower() if outcome else None,
            "opening":opening(board)}

def score_value(info, color):
    return info["score"].pov(color).score(mate_score=10000)

VALUES = {chess.PAWN:1,chess.KNIGHT:3,chess.BISHOP:3,chess.ROOK:5,chess.QUEEN:9,chess.KING:100}
CENTER = [chess.D4,chess.E4,chess.D5,chess.E5]

def describe_move(board, move):
    color = board.turn
    piece = board.piece_at(move.from_square)
    name = PIECES[piece.symbol().lower()]
    dest = chess.square_name(move.to_square)
    san = board.san(move)
    victim = board.piece_at(move.to_square)
    after = board.copy(stack=False)
    after.push(move)
    notes, marks = [], []
    if after.is_checkmate():
        notes.append("This delivers checkmate. The king has no legal escape.")
    elif after.is_check():
        notes.append("This checks the king, so the opponent must respond.")
    if board.is_castling(move):
        notes.append("Castling moves your king away from the center and activates a rook.")
    if victim or board.is_en_passant(move):
        captured = PIECES[victim.symbol().lower()] if victim else "pawn"
        notes.append("You capture the "+captured+" on "+dest+("." if victim else " by en passant."))
    if move.promotion:
        notes.append("Your pawn promotes to a "+chess.piece_name(move.promotion)+".")
    attackers = []
    for sq in after.attacks(move.to_square):
        target = after.piece_at(sq)
        if target and target.color != color:
            attackers.append((VALUES[target.piece_type],sq,target))
    attackers.sort(key=lambda x:x[0],reverse=True)
    for _,sq,target in attackers[:3]:
        if target.piece_type == chess.KING:
            continue
        marks.append({"square":chess.square_name(sq),"kind":"attack"})
    important = [x for x in attackers if x[0]>=3]
    if len(important)>=2:
        notes.append("This attacks multiple valuable pieces: "+", ".join(chess.piece_name(t.piece_type)+" on "+chess.square_name(sq) for _,sq,t in important[:3])+". Check for a fork.")
    elif attackers:
        targets = [chess.piece_name(t.piece_type)+" on "+chess.square_name(sq) for _,sq,t in attackers if t.piece_type!=chess.KING]
        if targets:
            notes.append("From "+dest+", your "+name+" attacks "+", ".join(targets[:3])+".")
    recaptures = [m for m in after.legal_moves if m.to_square==move.to_square and after.is_capture(m)]
    if recaptures:
        cheapest = min(recaptures,key=lambda m:VALUES[after.piece_at(m.from_square).piece_type])
        notes.append("Watch out: the opponent can capture this piece with "+after.san(cheapest)+".")
        marks.append({"square":dest,"kind":"danger"})
    friends = [sq for sq in after.attacks(move.to_square) if (t:=after.piece_at(sq)) and t.color==color]
    if friends and len(notes)<3:
        notes.append("It also protects "+", ".join(chess.piece_name(after.piece_at(sq).piece_type)+" on "+chess.square_name(sq) for sq in friends[:2])+".")
    controlled = [chess.square_name(sq) for sq in CENTER if sq in after.attacks(move.to_square) or sq==move.to_square]
    if controlled and len(notes)<3:
        notes.append("It influences the center at "+", ".join(controlled)+".")
    if piece.piece_type in (chess.KNIGHT,chess.BISHOP) and chess.square_rank(move.from_square)==(0 if color else 7):
        notes.append("It develops a minor piece off the back rank.")
    if not notes:
        notes.append("Your "+name+" moves to "+dest+", where it controls "+str(len(after.attacks(move.to_square)))+" squares.")
    return {"text":" ".join(notes[:4]),"marks":marks,"san":san}

def line_details(board, info):
    pv = info.get("pv", [])
    if not pv:
        return None
    move = pv[0]
    temp = board.copy()
    san_line, steps = [], []
    for item in pv[:6]:
        if item not in temp.legal_moves:
            break
        details = move_details(temp,item)
        lesson = describe_move(temp,item)
        san_line.append(details["san"])
        steps.append({**details,"explanation":lesson["text"],"marks":lesson["marks"]})
        temp.push(item)
    score = info["score"].pov(board.turn)
    return {**move_details(board,move), "cp":score.score(mate_score=10000),
            "mate":score.mate(), "line":" ".join(san_line), "depth":info.get("depth",0),
            "explanation":steps[0]["explanation"],"marks":steps[0]["marks"],"steps":steps}

def analyze(engine, board):
    if board.is_game_over(claim_draw=True):
        return []
    key = tuple(m.uci() for m in board.move_stack)
    with CACHE_LOCK:
        if key in ANALYSIS_CACHE:
            ANALYSIS_CACHE.move_to_end(key)
            return ANALYSIS_CACHE[key]
    infos = engine.analyse(board, chess.engine.Limit(time=0.35, depth=14),
                           multipv=min(3,board.legal_moves.count()), options={"Skill Level":20})
    lines = [line for info in infos if (line := line_details(board,info)) is not None]
    if lines:
        with CACHE_LOCK:
            ANALYSIS_CACHE[key] = lines
            ANALYSIS_CACHE.move_to_end(key)
            while len(ANALYSIS_CACHE) > CACHE_LIMIT:
                ANALYSIS_CACHE.popitem(last=False)
    return lines

def idea(board, move):
    name = PIECES[board.piece_at(move.from_square).symbol().lower()]
    if board.is_castling(move):
        return "Castling protects your king and brings a rook closer to the center."
    if move.promotion:
        return "This promotes your pawn to a stronger piece."
    if board.gives_check(move):
        return "This gives check, forcing your opponent to respond to your king threat."
    if board.is_capture(move):
        return "This captures material. Check whether your opponent can recapture safely."
    if name in ("knight","bishop") and chess.square_rank(move.from_square) in (0,7):
        return "This develops a minor piece from its starting rank. Look for active squares and king safety."
    if chess.square_name(move.to_square) in ("d4","e4","d5","e5"):
        return "This occupies the center, where pieces often have more influence."
    return "Compare the continuation with your move: look at threats, defended pieces and king safety."

def grade(engine, board, move, lines):
    played = move_details(board,move)
    if not lines:
        return {"label":"Played", "played":played, "message":"No engine comparison was available.", "loss":None}
    best = lines[0]
    if move.uci() == best["uci"]:
        loss = 0
    else:
        known = next((l for l in lines if l["uci"]==move.uci()), None)
        if known is not None:
            actual = known["cp"]
        else:
            info = engine.analyse(board, chess.engine.Limit(time=0.35,depth=14),
                                  root_moves=[move], options={"Skill Level":20})
            actual = score_value(info,board.turn)
        loss = max(0,best["cp"]-actual)
    if move.uci()==best["uci"]: label="Best move"
    elif loss<=25: label="Excellent"
    elif loss<=65: label="Good"
    elif loss<=120: label="Inaccuracy"
    elif loss<=250: label="Mistake"
    else: label="Blunder"
    recommended = chess.Move.from_uci(best["uci"])
    played_lesson = describe_move(board,move)
    actual_line = next((l for l in lines if l["uci"]==move.uci()),None)
    if actual_line is None and move.uci()!=best["uci"]:
        actual_line = line_details(board,info)
    msg = played_lesson["text"]
    if actual_line and len(actual_line.get("steps",[]))>1:
        reply=actual_line["steps"][1]
        msg += " A possible reply is "+reply["san"]+". "+reply["explanation"].replace("Your ","Their ").replace("You capture","They capture")
    if label not in ("Best move","Excellent","Good"):
        msg += " Instead, consider "+best["san"]+". "+best["explanation"]
    if label=="Best move": msg="You found Stockfish's top choice! "+msg
    if played["san"] in opening(board)["moves"]:
        msg += " Your move is also in the curated opening guide."
    return {"label":label,"played":played,"best":best,"loss":loss,"message":msg,"alternatives":lines,"played_line":actual_line,"before":[m.uci() for m in board.move_stack]}

def bot_move(engine, board, level):
    skill, depth = LEVELS[level]
    if level == "starter" and random.random() < 0.30:
        return random.choice(list(board.legal_moves))
    result = engine.play(board,chess.engine.Limit(depth=depth,time=0.25),
                         options={"Skill Level":skill})
    if result.move not in board.legal_moves:
        raise RuntimeError("Engine returned no legal move.")
    return result.move

def input_data():
    data = request.get_json(silent=True)
    if not isinstance(data,dict):
        raise ValueError("Expected a JSON object.")
    board = replay(data.get("history",[]))
    human = data.get("color","white")
    level = data.get("level","starter")
    if human not in ("white","black") or not isinstance(level,str) or level not in LEVELS:
        raise ValueError("Invalid player settings.")
    return data,board,human,level

@app.errorhandler(ValueError)
def bad_input(error):
    return jsonify(error=str(error)),400

@app.errorhandler(Busy)
def busy(error):
    return jsonify(error="Coach is busy. Please retry in a moment."),503

@app.errorhandler(chess.engine.EngineError)
@app.errorhandler(TimeoutError)
@app.errorhandler(OSError)
def engine_error(error):
    app.logger.warning("Engine unavailable: %s",error)
    return jsonify(error="Stockfish is temporarily unavailable. Please retry."),503

@app.get("/")
def home():
    return send_from_directory(app.static_folder,"index.html")

@app.get("/health")
def health():
    return (jsonify(status="ok"),200) if os.path.isfile(ENGINE) and os.access(ENGINE,os.X_OK) else (jsonify(status="engine missing"),503)

@app.post("/api/inspect")
def inspect_move():
    data,board,human,level=input_data()
    move=validate_human_move(data,board,human)
    with engine_session() as engine:
        info=engine.analyse(board,chess.engine.Limit(time=0.30,depth=14),root_moves=[move],options={"Skill Level":20})
        line=line_details(board,info)
    return jsonify(line=line)

@app.post("/api/review")
def review_position():
    data,board,human,level = input_data()
    return jsonify(position=position(board))

@app.post("/api/position")
def get_position():
    data,board,human,level = input_data()
    lines=[]
    with engine_session() as engine:
        if not board.is_game_over(claim_draw=True) and board.turn != (human=="white"):
            board.push(bot_move(engine,board,level))
        if data.get("hints",True):
            lines=analyze(engine,board)
    return jsonify(position=position(board),hints=lines)

def validate_human_move(data, board, human):
    if board.is_game_over(claim_draw=True) or board.turn != (human=="white"):
        raise ValueError("It is not your turn.")
    uci = data.get("move")
    if not isinstance(uci, str) or len(uci) not in (4,5):
        raise ValueError("Select a legal move.")
    move = chess.Move.from_uci(uci)
    if move not in board.legal_moves:
        raise ValueError("That move is not legal.")
    return move

@app.post("/api/turn")
def fast_turn():
    data,board,human,level = input_data()
    board.push(validate_human_move(data,board,human))
    if not board.is_game_over(claim_draw=True):
        with engine_session() as engine:
            board.push(bot_move(engine,board,level))
    return jsonify(position=position(board))

@app.post("/api/coach")
def coach():
    data,board,human,level = input_data()
    move = validate_human_move(data,board,human)
    # Accept only a validated continuation of this exact move, never a client score.
    after = replay(data.get("after",[]))
    before = [m.uci() for m in board.move_stack]
    actual = [m.uci() for m in after.move_stack]
    if actual[:len(before)+1] != before+[move.uci()] or len(actual) not in (len(before)+1,len(before)+2):
        raise ValueError("Invalid coaching continuation.")
    if not after.is_game_over(claim_draw=True) and after.turn != (human=="white"):
        raise ValueError("Incomplete coaching continuation.")
    with engine_session() as engine:
        lines = analyze(engine,board)
        feedback = grade(engine,board,move,lines)
        hints = analyze(engine,after) if data.get("hints",True) else []
    return jsonify(feedback=feedback,hints=hints)

@app.post("/api/move")
def play():
    data,board,human,level=input_data()
    if board.is_game_over(claim_draw=True) or board.turn!=(human=="white"):
        raise ValueError("It is not your turn.")
    uci=data.get("move")
    if not isinstance(uci,str) or len(uci) not in (4,5):
        raise ValueError("Select a legal move.")
    move=chess.Move.from_uci(uci)
    if move not in board.legal_moves:
        raise ValueError("That move is not legal.")
    with engine_session() as engine:
        lines=analyze(engine,board)
        feedback=grade(engine,board,move,lines)
        board.push(move)
        if not board.is_game_over(claim_draw=True):
            board.push(bot_move(engine,board,level))
        hints=analyze(engine,board) if data.get("hints",True) else []
    return jsonify(position=position(board),feedback=feedback,hints=hints)

if __name__=="__main__":
    app.run(host="0.0.0.0",port=int(os.getenv("PORT","10000")))
