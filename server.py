import asyncio
import base64
import hashlib
import heapq
import json
import math
import mimetypes
import os
import random
import struct
import time
import urllib.parse
from pathlib import Path
from typing import Dict, List, Optional, Tuple

# ---------------------------------------------------------------------------
# Configuration & Constants (ANABASIS v2 — per GDD.md)
# ---------------------------------------------------------------------------

HOST = os.environ.get("HOST", "0.0.0.0")
PORT = int(os.environ.get("PORT", "8080"))
PUBLIC_DIR = Path(__file__).parent / "public"

MAP_W = 48
MAP_H = 32
TICK_RATE = 20  # Hz
TICK_DT = 1.0 / TICK_RATE
ECON_INTERVAL = 1.0

BASE_STORAGE = 500
TAX_PER_CITIZEN = 0.04  # gold/sec per citizen
FOOD_PER_CITIZEN = 0.09  # food/sec per citizen
ARMY_POP_RATIO = 0.30
BUILD_RADIUS = 6.2
SQUAD_MAX = 1
RECONNECT_GRACE = 30.0
BROADCAST_INTERVAL = 0.095  # ~10.5 Hz (smooth with client interpolation, light on Render Free)

# Deposit reserves per resource tile & depleted residual yield
DEPOSIT_INITIAL = {
    "forest": 500.0,
    "stone": 400.0,
    "iron": 300.0,
}
DEPLETED_RATE_MULT = 0.25
DEPOSIT_YIELD_MULT = (1.0, 1.25, 1.60)  # extraction efficiency per level (1/2/3)

# Fog of war vision radii (in tiles)
VISION_CASTLE = 8.5
VISION_TOWER = 8.0
VISION_BUILDING = 5.5
VISION_INFANTRY = 6.2
VISION_ARCHER = 7.0
VISION_CATAPULT = 7.6
VISION_HEALER = 5.5
VISION_ENGINEER = 5.8

RESOURCE_KEYS = ("wood", "stone", "iron", "gold", "food", "weapons", "armor")
STORABLE_KEYS = ("wood", "stone", "iron", "food")
TRADABLE_KEYS = ("wood", "stone", "iron", "food")

BASE_MARKET_PRICES = {
    "wood": 2.4,
    "stone": 3.8,
    "iron": 6.0,
    "food": 2.2,
}
MARKET_SPREAD = 0.18  # buy = mid*(1+spread), sell = mid*(1-spread)
MARKET_LOT = 10

# Each building has 3 levels: level 1 (base), level 2 (cheaper boost), level 3 (adds rare resource)
BUILDINGS = {
    "castle": {
        "name": "Замок",
        "cat": "base",
        "hp": [900, 1350, 1950],
        "build_time": 1,
        "cost": [{"wood": 0, "stone": 0, "iron": 0, "gold": 0}],
        "upgrade_cost": [
            {"wood": 120, "stone": 120, "iron": 25, "gold": 80},
            {"wood": 200, "stone": 240, "iron": 90, "gold": 180},
        ],
        "pop": [20, 28, 36],
        "tower_limit": [1, 2, 3],
        "range": 4.2,
        "dps": [12, 16, 22],
    },
    "house": {
        "name": "Дом",
        "cat": "base",
        "hp": [160, 230, 320],
        "build_time": 7.5,
        "cost": {"wood": 40, "stone": 15, "iron": 0, "gold": 0},
        "upgrade_cost": [
            {"wood": 45, "stone": 25, "iron": 0, "gold": 0},
            {"wood": 75, "stone": 55, "iron": 18, "gold": 30},
        ],
        "pop": [10, 16, 24],
    },
    "warehouse": {
        "name": "Склад",
        "cat": "base",
        "hp": [220, 320, 440],
        "build_time": 8.5,
        "cost": {"wood": 55, "stone": 35, "iron": 0, "gold": 0},
        "upgrade_cost": [
            {"wood": 55, "stone": 40, "iron": 0, "gold": 0},
            {"wood": 85, "stone": 70, "iron": 25, "gold": 35},
        ],
        "storage": [400, 700, 1100],
        "aura_radius": 4.0,
        "aura_bonus": [0.15, 0.25, 0.35],
    },
    "market": {
        "name": "Рынок",
        "cat": "base",
        "hp": [210, 300, 410],
        "build_time": 10.0,
        "cost": {"wood": 65, "stone": 40, "iron": 0, "gold": 35},
        "upgrade_cost": [
            {"wood": 60, "stone": 45, "iron": 0, "gold": 40},
            {"wood": 90, "stone": 75, "iron": 25, "gold": 70},
        ],
        "spread": [0.18, 0.12, 0.07],
        "gold_rate": [0.3, 0.65, 1.1],
    },
    "farm": {
        "name": "Ферма",
        "cat": "econ",
        "hp": [130, 190, 270],
        "build_time": 7.0,
        "cost": {"wood": 40, "stone": 0, "iron": 0, "gold": 0},
        "upgrade_cost": [
            {"wood": 40, "stone": 20, "iron": 0, "gold": 0},
            {"wood": 65, "stone": 45, "iron": 12, "gold": 25},
        ],
        "prod_res": "food",
        "prod_rate": [1.4, 2.3, 3.5],  # per sec; +50% on fertile terrain
        "allow_terrain": ["grass", "fertile"],
    },
    "lumber": {
        "name": "Лесопилка",
        "cat": "econ",
        "hp": [140, 210, 290],
        "build_time": 6.5,
        "cost": {"wood": 35, "stone": 0, "iron": 0, "gold": 0},
        "upgrade_cost": [
            {"wood": 40, "stone": 25, "iron": 0, "gold": 0},
            {"wood": 60, "stone": 55, "iron": 15, "gold": 25},
        ],
        "prod_res": "wood",
        "prod_rate": [1.8, 2.9, 4.3],
        "allow_terrain": ["forest"],
    },
    "quarry": {
        "name": "Каменоломня",
        "cat": "econ",
        "hp": [180, 260, 360],
        "build_time": 8.5,
        "cost": {"wood": 50, "stone": 15, "iron": 0, "gold": 0},
        "upgrade_cost": [
            {"wood": 55, "stone": 30, "iron": 0, "gold": 0},
            {"wood": 80, "stone": 65, "iron": 18, "gold": 30},
        ],
        "prod_res": "stone",
        "prod_rate": [1.3, 2.2, 3.3],
        "allow_terrain": ["stone"],
    },
    "iron_mine": {
        "name": "Железный рудник",
        "cat": "econ",
        "hp": [200, 290, 400],
        "build_time": 10.5,
        "cost": {"wood": 65, "stone": 40, "iron": 0, "gold": 0},
        "upgrade_cost": [
            {"wood": 60, "stone": 45, "iron": 12, "gold": 0},
            {"wood": 95, "stone": 85, "iron": 30, "gold": 45},
        ],
        "prod_res": "iron",
        "prod_rate": [0.8, 1.4, 2.1],
        "allow_terrain": ["iron"],
    },
    "armory": {
        "name": "Оружейная",
        "cat": "army",
        "hp": [220, 320, 430],
        "build_time": 11.0,
        "cost": {"wood": 65, "stone": 50, "iron": 15, "gold": 20},
        "upgrade_cost": [
            {"wood": 65, "stone": 50, "iron": 20, "gold": 25},
            {"wood": 100, "stone": 85, "iron": 40, "gold": 55},
        ],
        "atk_bonus": [0.10, 0.16, 0.22],
        "iron_upkeep": [0.35, 0.55, 0.80],
    },
    "blacksmith": {
        "name": "Бронник",
        "cat": "army",
        "hp": [220, 320, 430],
        "build_time": 11.0,
        "cost": {"wood": 60, "stone": 55, "iron": 18, "gold": 20},
        "upgrade_cost": [
            {"wood": 60, "stone": 55, "iron": 20, "gold": 25},
            {"wood": 95, "stone": 85, "iron": 40, "gold": 55},
        ],
        "def_bonus": [0.08, 0.13, 0.18],
        "iron_upkeep": [0.35, 0.55, 0.80],
    },
    "barracks": {
        "name": "Казарма",
        "cat": "army",
        "hp": [260, 380, 520],
        "build_time": 11.5,
        "cost": {"wood": 80, "stone": 55, "iron": 0, "gold": 15},
        "upgrade_cost": [
            {"wood": 75, "stone": 65, "iron": 20, "gold": 30},
            {"wood": 115, "stone": 105, "iron": 40, "gold": 65},
        ],
        "train_speed": [1.0, 1.35, 1.75],
    },
    "workshop": {
        "name": "Инж. цех",
        "cat": "army",
        "hp": [240, 350, 480],
        "build_time": 12.0,
        "cost": {"wood": 75, "stone": 60, "iron": 15, "gold": 25},
        "upgrade_cost": [
            {"wood": 70, "stone": 55, "iron": 20, "gold": 35},
            {"wood": 105, "stone": 90, "iron": 40, "gold": 70},
        ],
        "train_speed": [1.0, 1.35, 1.75],
    },
    "tower": {
        "name": "Башня",
        "cat": "army",
        "hp": [340, 480, 660],
        "build_time": 13.5,
        "cost": {"wood": 80, "stone": 105, "iron": 30, "gold": 45},
        "upgrade_cost": [
            {"wood": 75, "stone": 95, "iron": 30, "gold": 45},
            {"wood": 110, "stone": 140, "iron": 65, "gold": 85},
        ],
        "range": [5.0, 5.6, 6.2],
        "dps": [20, 30, 42],
    },
    "wall": {
        "name": "Стена",
        "cat": "army",
        "hp": [260],
        "build_time": 3.5,
        "cost": {"wood": 0, "stone": 10, "iron": 0, "gold": 0},
        "upgrade_cost": [],
        "allow_terrain": ["grass", "fertile", "forest", "stone", "iron"],
    },
    "gate": {
        "name": "Ворота",
        "cat": "army",
        "hp": [200],
        "build_time": 5.0,
        "cost": {"wood": 30, "stone": 0, "iron": 0, "gold": 15},
        "upgrade_cost": [],
        "allow_terrain": ["grass", "fertile", "forest", "stone", "iron"],
    },
}

UNIT_SPECS = {
    "infantry": {
        "name": "Пехота",
        "hp_per_unit": 48.0,
        "dps_per_unit": 8.0,
        "range": 0.85,
        "aggro_range": 3.4,
        "speed": 1.75,
        "building_mult": 0.45,
        "gate_mult": 0.85,
        "wall_mult": 0.20,
        "pop_cost": 1,
        "upkeep_gold": 0.10,
        "cost": {"wood": 12, "stone": 0, "iron": 4, "gold": 10},
        "train_time": 3.2,
    },
    "archer": {
        "name": "Лучник",
        "hp_per_unit": 29.0,
        "dps_per_unit": 6.8,
        "range": 3.3,
        "aggro_range": 4.2,
        "speed": 1.60,
        "building_mult": 0.0,
        "pop_cost": 1,
        "upkeep_gold": 0.10,
        "cost": {"wood": 18, "stone": 0, "iron": 2, "gold": 12},
        "train_time": 3.6,
    },
    "healer": {
        "name": "Лекарь",
        "hp_per_unit": 26.0,
        "dps_per_unit": 0.0,
        "range": 2.4,
        "aggro_range": 0.0,
        "heal_rate": 3.5,
        "speed": 1.65,
        "building_mult": 0.0,
        "pop_cost": 1,
        "upkeep_gold": 0.12,
        "cost": {"wood": 10, "stone": 0, "iron": 0, "gold": 16},
        "train_time": 4.0,
    },
    "catapult": {
        "name": "Катапульта",
        "hp_per_unit": 85.0,
        "dps_per_unit": 4.0,
        "range": 5.4,
        "aggro_range": 5.8,
        "speed": 0.85,
        "building_mult": 5.5,
        "pop_cost": 2,
        "upkeep_gold": 0.35,
        "upkeep_wood": 0.06,
        "cost": {"wood": 45, "stone": 20, "iron": 12, "gold": 30},
        "train_time": 8.0,
    },
    "engineer": {
        "name": "Инженер",
        "hp_per_unit": 30.0,
        "dps_per_unit": 0.0,
        "range": 2.4,
        "aggro_range": 0.0,
        "repair_unit_rate": 5.0,
        "repair_bld_rate": 7.0,
        "speed": 1.50,
        "building_mult": 0.0,
        "pop_cost": 1,
        "upkeep_gold": 0.12,
        "cost": {"wood": 14, "stone": 0, "iron": 4, "gold": 18},
        "train_time": 4.5,
    },
}

STARTING_RESOURCES = {
    "wood": 115.0,
    "stone": 65.0,
    "iron": 15.0,
    "gold": 80.0,
    "food": 65.0,
    "weapons": 1.0,
    "armor": 1.0,
}

P1_CASTLE = (6, 25)


def dist(x1: float, y1: float, x2: float, y2: float) -> float:
    return math.hypot(x2 - x1, y2 - y1)


def clamp(v: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, v))


def generate_room_code() -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    return "".join(random.choice(alphabet) for _ in range(4))


# ---------------------------------------------------------------------------
# Symmetrical 48×32 Map Generator (No Water, Small Volumetric Clusters)
# ---------------------------------------------------------------------------

def generate_map(seed: Optional[int] = None) -> List[List[str]]:
    rng = random.Random(seed)
    grid = [["grass" for _ in range(MAP_W)] for _ in range(MAP_H)]

    def set_sym(x: int, y: int, kind: str):
        if 0 <= x < MAP_W and 0 <= y < MAP_H:
            grid[y][x] = kind
            grid[MAP_H - 1 - y][MAP_W - 1 - x] = kind

    def paint_cluster(cx: int, cy: int, kind: str, size: int, replace_only: bool = True):
        cells = [(cx, cy)]
        placed = 0
        attempts = 0
        while placed < size and attempts < size * 10:
            attempts += 1
            bx, by = rng.choice(cells)
            nx = bx + rng.choice((-1, 0, 1))
            ny = by + rng.choice((-1, 0, 1))
            if not (1 <= nx < MAP_W - 1 and 1 <= ny < MAP_H - 1):
                continue
            # Keep castle clear zone open
            for qx, qy in (P1_CASTLE, (MAP_W - 1 - P1_CASTLE[0], MAP_H - 1 - P1_CASTLE[1])):
                if abs(nx - qx) <= 2 and abs(ny - qy) <= 2:
                    nx = -1
                    break
            if nx < 0:
                continue
            if replace_only and grid[ny][nx] != "grass":
                continue
            set_sym(nx, ny, kind)
            cells.append((nx, ny))
            placed += 1

    # Guaranteed fair starter clusters near P1 Castle (6, 25) and mirrored P2
    paint_cluster(3, 21, "forest", 4)
    paint_cluster(10, 28, "forest", 3)
    paint_cluster(2, 28, "stone", 3)
    paint_cluster(11, 22, "iron", 3)
    paint_cluster(7, 29, "fertile", 5)
    paint_cluster(9, 24, "fertile", 4)

    # Secondary expansion clusters in each half
    for _ in range(7):
        paint_cluster(rng.randint(3, 22), rng.randint(3, 28), "forest", rng.randint(3, 5))
    for _ in range(5):
        paint_cluster(rng.randint(4, 22), rng.randint(3, 28), "stone", rng.randint(2, 4))
    for _ in range(4):
        paint_cluster(rng.randint(6, 23), rng.randint(4, 27), "iron", rng.randint(2, 3))
    for _ in range(5):
        paint_cluster(rng.randint(4, 22), rng.randint(4, 27), "fertile", rng.randint(4, 7))

    # Rich contested center nodes
    paint_cluster(23, 15, "iron", 3)
    paint_cluster(19, 12, "stone", 3)
    paint_cluster(18, 19, "forest", 4)
    paint_cluster(22, 19, "fertile", 5)

    # Guarantee Castle clear grass area
    for dx in range(-2, 3):
        for dy in range(-2, 3):
            if abs(dx) <= 1 and abs(dy) <= 1:
                set_sym(P1_CASTLE[0] + dx, P1_CASTLE[1] + dy, "grass")
    return grid


COOP_MAP_W = 56
COOP_MAP_H = 38
COOP_P1_CASTLE = (6, 31)
COOP_P2_CASTLE = (6, 6)
COOP_BOSS_CASTLE = (49, 18)


def generate_coop_map(seed: Optional[int] = None) -> List[List[str]]:
    """56x38 map for 2 humans (west) vs 1 Boss Bot (east)."""
    rng = random.Random(seed)
    w, h = COOP_MAP_W, COOP_MAP_H
    grid = [["grass" for _ in range(w)] for _ in range(h)]
    castles = (COOP_P1_CASTLE, COOP_P2_CASTLE, COOP_BOSS_CASTLE)

    def paint_cluster(cx: int, cy: int, kind: str, size: int, mirror_y: bool = False):
        cells = [(cx, cy)]
        placed = 0
        attempts = 0
        while placed < size and attempts < size * 12:
            attempts += 1
            bx, by = rng.choice(cells)
            nx = bx + rng.choice((-1, 0, 1))
            ny = by + rng.choice((-1, 0, 1))
            if not (1 <= nx < w - 1 and 1 <= ny < h - 1):
                continue
            bad = False
            for qx, qy in castles:
                if abs(nx - qx) <= 2 and abs(ny - qy) <= 2:
                    bad = True
                    break
            if bad or grid[ny][nx] != "grass":
                continue
            grid[ny][nx] = kind
            if mirror_y and 1 <= h - 1 - ny < h - 1:
                grid[h - 1 - ny][nx] = kind
            cells.append((nx, ny))
            placed += 1

    # Symmetric starter clusters for P1 (bottom-left) and P2 (top-left)
    paint_cluster(3, 27, "forest", 4, mirror_y=True)
    paint_cluster(11, 34, "forest", 3, mirror_y=True)
    paint_cluster(2, 34, "stone", 3, mirror_y=True)
    paint_cluster(12, 28, "iron", 3, mirror_y=True)
    paint_cluster(7, 35, "fertile", 5, mirror_y=True)
    paint_cluster(10, 31, "fertile", 4, mirror_y=True)

    # Rich clusters near Boss Bot (east)
    paint_cluster(45, 13, "forest", 5)
    paint_cluster(45, 24, "forest", 5)
    paint_cluster(52, 13, "stone", 4)
    paint_cluster(52, 24, "stone", 4)
    paint_cluster(44, 19, "iron", 4)
    paint_cluster(50, 23, "fertile", 5)
    paint_cluster(50, 14, "fertile", 5)

    # Contested center clusters
    for _ in range(8):
        paint_cluster(rng.randint(15, 42), rng.randint(3, h - 4), "forest", rng.randint(3, 5))
    for _ in range(6):
        paint_cluster(rng.randint(16, 42), rng.randint(3, h - 4), "stone", rng.randint(2, 4))
    for _ in range(5):
        paint_cluster(rng.randint(18, 41), rng.randint(4, h - 5), "iron", rng.randint(2, 4))
    for _ in range(6):
        paint_cluster(rng.randint(16, 42), rng.randint(4, h - 5), "fertile", rng.randint(4, 6))

    # Guarantee Castle clear grass areas
    for qx, qy in castles:
        for dx in range(-2, 3):
            for dy in range(-2, 3):
                if abs(dx) <= 1 and abs(dy) <= 1 and 0 <= qx + dx < w and 0 <= qy + dy < h:
                    grid[qy + dy][qx + dx] = "grass"
    return grid


# ---------------------------------------------------------------------------
# Pure Python Asyncio WebSocket Connection (RFC 6455)
# ---------------------------------------------------------------------------

WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"


class WebSocketClient:
    def __init__(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter):
        self.reader = reader
        self.writer = writer
        self.closed = False
        self.room_code: Optional[str] = None
        self.player_id: Optional[int] = None
        self._write_lock = asyncio.Lock()

    async def send_json(self, payload: dict):
        if self.closed:
            return
        data = json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
        await self._send_frame(0x1, data)

    async def _send_frame(self, opcode: int, data: bytes):
        if self.closed:
            return
        length = len(data)
        header = bytearray([0x80 | opcode])
        if length < 126:
            header.append(length)
        elif length < 65536:
            header.append(126)
            header.extend(struct.pack("!H", length))
        else:
            header.append(127)
            header.extend(struct.pack("!Q", length))
        try:
            async with self._write_lock:
                self.writer.write(header + data)
                await self.writer.drain()
        except Exception:
            self.closed = True

    async def recv_json(self) -> Optional[dict]:
        while not self.closed:
            try:
                head = await self.reader.readexactly(2)
            except (asyncio.IncompleteReadError, ConnectionError, OSError):
                self.closed = True
                return None

            b1, b2 = head[0], head[1]
            opcode = b1 & 0x0F
            masked = bool(b2 & 0x80)
            length = b2 & 0x7F

            try:
                if length == 126:
                    length = struct.unpack("!H", await self.reader.readexactly(2))[0]
                elif length == 127:
                    length = struct.unpack("!Q", await self.reader.readexactly(8))[0]
                if length > 2 * 1024 * 1024:
                    self.closed = True
                    return None
                mask_key = await self.reader.readexactly(4) if masked else b""
                payload = await self.reader.readexactly(length) if length > 0 else b""
            except (asyncio.IncompleteReadError, ConnectionError, OSError):
                self.closed = True
                return None

            if masked:
                payload = bytes(payload[i] ^ mask_key[i & 3] for i in range(len(payload)))

            if opcode == 0x8:
                self.closed = True
                try:
                    await self._send_frame(0x8, b"")
                except Exception:
                    pass
                return None
            elif opcode == 0x9:
                await self._send_frame(0xA, payload)
                continue
            elif opcode == 0xA:
                continue
            elif opcode == 0x1:
                try:
                    return json.loads(payload.decode("utf-8"))
                except Exception:
                    continue
        return None

    async def close(self):
        if not self.closed:
            self.closed = True
            try:
                self.writer.close()
                await self.writer.wait_closed()
            except Exception:
                pass


# ---------------------------------------------------------------------------
# ANABASIS v2 Authoritative Game Room
# ---------------------------------------------------------------------------

class GameRoom:
    def __init__(self, code: str, vs_bot: bool = False, coop: bool = False):
        self.code = code
        self.vs_bot = vs_bot
        self.coop = coop
        self.map_w = COOP_MAP_W if coop else MAP_W
        self.map_h = COOP_MAP_H if coop else MAP_H
        self.player_ids = (1, 2, 3) if coop else (1, 2)
        self.teams = {1: 1, 2: 1, 3: 2} if coop else {1: 1, 2: 2}
        self.bot_owner = 3 if coop else 2
        self.clients: Dict[int, WebSocketClient] = {}
        self.reconnect_tokens: Dict[int, str] = {}
        self.disconnected_at: Dict[int, float] = {}
        self.state = "waiting"
        self.winner: Optional[int] = None
        self.reason: str = ""
        self.elapsed: float = 0.0
        self.econ_timer: float = 0.0
        self.bot_timer: float = 1.5
        self.last_broadcast: float = 0.0
        self.next_id: int = 1
        self.grid: List[List[str]] = []
        self.deposits: Dict[Tuple[int, int], float] = {}
        self.low_gold: Dict[int, bool] = {}
        self.low_iron: Dict[int, bool] = {}
        self.resources: Dict[int, Dict[str, float]] = {}
        self.population: Dict[int, float] = {}
        self.market_prices: Dict[str, float] = {}
        self.buildings: List[dict] = []
        self.squads: List[dict] = []
        self.projectiles: List[dict] = []
        self.events: List[dict] = []
        self.created_at = time.time()
        self.reset_world()

    def team_of(self, owner: int) -> int:
        return self.teams.get(owner, owner)

    def is_enemy(self, a: int, b: int) -> bool:
        return self.team_of(a) != self.team_of(b)

    def reset_world(self):
        self.grid = generate_coop_map() if self.coop else generate_map()
        self.deposits = {}
        for y in range(self.map_h):
            for x in range(self.map_w):
                t = self.grid[y][x]
                if t in DEPOSIT_INITIAL:
                    self.deposits[(x, y)] = DEPOSIT_INITIAL[t]
        self.low_gold = {p: False for p in self.player_ids}
        self.low_iron = {p: False for p in self.player_ids}
        self.buildings = []
        self.squads = []
        self.projectiles = []
        self.events = []
        self.next_id = 1
        self.elapsed = 0.0
        self.econ_timer = 0.0
        self.bot_timer = 1.8
        self.winner = None
        self.reason = ""
        self.market_prices = dict(BASE_MARKET_PRICES)
        self.resources = {p: dict(STARTING_RESOURCES) for p in self.player_ids}
        self.population = {p: 20.0 for p in self.player_ids}

        if self.coop:
            # Humans: P1 (bottom-left) & P2 (top-left)
            for pid, (px, py) in ((1, COOP_P1_CASTLE), (2, COOP_P2_CASTLE)):
                self._spawn_building(pid, "castle", px, py, built=True)
                for ox, oy in ((1.6, -0.7), (2.2, -0.1), (1.7, 0.5)):
                    self._spawn_squad(pid, "infantry", px + ox, py + oy, count=1)
            # Boss Bot: P3 (east), Castle lvl 2, x1.8 starter resources, stronger garrison
            bx, by = COOP_BOSS_CASTLE
            boss_c = self._spawn_building(3, "castle", bx, by, built=True)
            boss_c["level"] = 2
            boss_c["max_hp"] = float(BUILDINGS["castle"]["hp"][1])
            boss_c["hp"] = boss_c["max_hp"]
            self.population[3] = 28.0
            for k in ("wood", "stone", "iron", "gold", "food"):
                self.resources[3][k] = STARTING_RESOURCES[k] * 1.8
            for ox, oy in ((-1.8, -0.8), (-2.3, -0.2), (-2.3, 0.4), (-1.8, 1.0)):
                self._spawn_squad(3, "infantry", bx + ox, by + oy, count=1)
            for ox, oy in ((-1.2, -1.2), (-1.2, 1.2)):
                self._spawn_squad(3, "archer", bx + ox, by + oy, count=1)
        else:
            # Standard 1x1 / vs_bot
            p1x, p1y = P1_CASTLE
            self._spawn_building(1, "castle", p1x, p1y, built=True)
            for ox, oy in ((1.6, -0.7), (2.2, -0.1), (1.7, 0.5)):
                self._spawn_squad(1, "infantry", p1x + ox, p1y + oy, count=1)

            p2x, p2y = self.map_w - 1 - p1x, self.map_h - 1 - p1y
            self._spawn_building(2, "castle", p2x, p2y, built=True)
            for ox, oy in ((-1.6, 0.7), (-2.2, 0.1), (-1.7, -0.5)):
                self._spawn_squad(2, "infantry", p2x + ox, p2y + oy, count=1)

    def _new_id(self) -> int:
        i = self.next_id
        self.next_id += 1
        return i

    def _spawn_building(self, owner: int, kind: str, tx: int, ty: int, built: bool = False) -> dict:
        spec = BUILDINGS[kind]
        max_hp = spec["hp"][0]
        start_hp = max_hp if built else max(10.0, max_hp * 0.2)
        b = {
            "id": self._new_id(),
            "owner": owner,
            "type": kind,
            "tx": tx,
            "ty": ty,
            "x": tx + 0.5,
            "y": ty + 0.5,
            "level": 1,
            "hp": float(start_hp),
            "max_hp": float(max_hp),
            "build_prog": 1.0 if built else 0.0,
            "built": built,
            "queue": [],  # list of unit types ("infantry" / "archer")
            "train_prog": 0.0,
            "hit_flash": 0.0,
            "shot_cd": 0.0,
            "open": False,  # used by gate (False = closed/blocked, True = open/passable)
            "rot": 0,       # 0 = horizontal, 1 = vertical (for wall/gate)
            "total_cost": (
                {"wood": 120, "stone": 120, "iron": 20, "gold": 0}
                if kind == "castle"
                else dict(spec["cost"] if isinstance(spec["cost"], dict) else spec["cost"][0])
            ),
        }
        self.buildings.append(b)
        return b

    def _spawn_squad(self, owner: int, utype: str, x: float, y: float, count: int = 1) -> dict:
        spec = UNIT_SPECS[utype]
        max_hp = spec["hp_per_unit"] * SQUAD_MAX
        hp = spec["hp_per_unit"] * count
        s = {
            "id": self._new_id(),
            "owner": owner,
            "type": utype,
            "x": clamp(x, 0.5, self.map_w - 0.5),
            "y": clamp(y, 0.5, self.map_h - 0.5),
            "hp": float(hp),
            "max_hp": float(max_hp),
            "path": [],
            "retreating": False,  # True when player issued explicit move
            "target_squad": None,
            "target_building": None,
            "hit_flash": 0.0,
            "shot_cd": 0.0,
            "facing": 0.0 if owner == 1 else math.pi,
            "formation": "normal",  # "tight" | "normal" | "loose"
            "stance": "normal",     # "normal" | "attack_move" | "hold"
        }
        self.squads.append(s)
        return s

    # ------------------------------------------------------------------
    # Economy Helpers
    # ------------------------------------------------------------------

    def get_storage_cap(self, owner: int) -> float:
        cap = float(BASE_STORAGE)
        for b in self.buildings:
            if b["owner"] == owner and b["built"] and b["type"] == "warehouse":
                cap += BUILDINGS["warehouse"]["storage"][b["level"] - 1]
        return cap

    def get_storage_used(self, owner: int) -> float:
        r = self.resources[owner]
        return sum(r.get(k, 0.0) for k in STORABLE_KEYS)

    def get_warehouse_bonus(self, owner: int, tx: int, ty: int) -> float:
        """Best aura bonus from nearby built Warehouses for resource buildings."""
        spec = BUILDINGS["warehouse"]
        radius = spec["aura_radius"]
        best = 0.0
        bx, by = tx + 0.5, ty + 0.5
        for b in self.buildings:
            if b["owner"] == owner and b["built"] and b["type"] == "warehouse":
                if dist(b["x"], b["y"], bx, by) <= radius:
                    best = max(best, spec["aura_bonus"][b["level"] - 1])
        return best

    def get_pop_cap(self, owner: int) -> int:
        cap = 0
        for b in self.buildings:
            if b["owner"] == owner and b["built"] and b["type"] in ("castle", "house"):
                cap += BUILDINGS[b["type"]]["pop"][b["level"] - 1]
        return cap

    def get_army_cap(self, owner: int) -> int:
        return int(math.floor(self.population[owner] * ARMY_POP_RATIO))

    def get_squad_count(self, s: dict) -> int:
        spec = UNIT_SPECS[s["type"]]
        return max(1, min(SQUAD_MAX, int(math.ceil(s["hp"] / spec["hp_per_unit"]))))

    def get_army_used(self, owner: int) -> int:
        used = sum(
            self.get_squad_count(s) * UNIT_SPECS[s["type"]].get("pop_cost", 1)
            for s in self.squads
            if s["owner"] == owner
        )
        for b in self.buildings:
            if b["owner"] == owner and b["type"] in ("barracks", "workshop"):
                used += sum(UNIT_SPECS[ut].get("pop_cost", 1) for ut in b["queue"])
        return used

    def has_workshop(self, owner: int) -> bool:
        return any(b["owner"] == owner and b["built"] and b["type"] == "workshop" for b in self.buildings)

    def get_army_upkeep(self, owner: int) -> Tuple[float, float]:
        """Returns (gold_per_sec, wood_per_sec) upkeep for alive army units."""
        gold = 0.0
        wood = 0.0
        for s in self.squads:
            if s["owner"] == owner:
                sp = UNIT_SPECS[s["type"]]
                gold += sp.get("upkeep_gold", 0.0)
                wood += sp.get("upkeep_wood", 0.0)
        return (gold, wood)

    def get_army_bonuses(self, owner: int) -> Tuple[float, float]:
        """Returns (atk_bonus_pct, def_bonus_pct) directly from built Armory / Blacksmith buildings."""
        atk = 0.0
        dfn = 0.0
        for b in self.buildings:
            if b["owner"] != owner or not b["built"]:
                continue
            lv = b["level"] - 1
            if b["type"] == "armory":
                atk += BUILDINGS["armory"]["atk_bonus"][lv]
            elif b["type"] == "blacksmith":
                dfn += BUILDINGS["blacksmith"]["def_bonus"][lv]
        atk = min(0.45, atk)
        dfn = min(0.35, dfn)
        # Halve bonuses if unable to pay army gold upkeep OR armory/blacksmith iron upkeep
        if self.low_gold.get(owner, False):
            atk *= 0.5
            dfn *= 0.5
        elif self.low_iron.get(owner, False):
            atk *= 0.5
            dfn *= 0.5
        return (atk, dfn)

    def get_castle_level(self, owner: int) -> int:
        c = next((b for b in self.buildings if b["owner"] == owner and b["type"] == "castle"), None)
        return c["level"] if c else 1

    def get_tower_limit(self, owner: int) -> int:
        lv = self.get_castle_level(owner)
        base = BUILDINGS["castle"]["tower_limit"][lv - 1]
        return base + (2 if (self.coop and owner == self.bot_owner) else 0)

    def get_tower_count(self, owner: int) -> int:
        return sum(1 for b in self.buildings if b["owner"] == owner and b["type"] == "tower")

    def has_market(self, owner: int) -> bool:
        return any(b["owner"] == owner and b["built"] and b["type"] == "market" for b in self.buildings)

    def get_market_spread(self, owner: int) -> float:
        """Best (lowest) trade spread from player's highest-level built Market."""
        spreads = BUILDINGS["market"]["spread"]
        best = MARKET_SPREAD
        found = False
        for b in self.buildings:
            if b["owner"] == owner and b["built"] and b["type"] == "market":
                sp = spreads[b["level"] - 1]
                best = sp if not found else min(best, sp)
                found = True
        return best

    def _can_afford(self, owner: int, cost: dict) -> bool:
        r = self.resources[owner]
        return all(r.get(k, 0.0) >= v - 1e-6 for k, v in cost.items())

    def _pay(self, owner: int, cost: dict):
        r = self.resources[owner]
        for k, v in cost.items():
            r[k] = max(0.0, r[k] - v)

    def _add_res(self, owner: int, key: str, amt: float):
        if key == "gold":
            self.resources[owner]["gold"] += amt
        else:
            cap = self.get_storage_cap(owner)
            used = self.get_storage_used(owner)
            space = max(0.0, cap - used)
            if space > 0.0:
                self.resources[owner][key] += min(amt, space)

    def _is_tile_occupied(self, tx: int, ty: int) -> bool:
        return any(b["tx"] == tx and b["ty"] == ty for b in self.buildings)

    def _is_walk_blocked(self, tx: int, ty: int) -> bool:
        if tx < 0 or ty < 0 or tx >= self.map_w or ty >= self.map_h:
            return True
        for b in self.buildings:
            if b["tx"] == tx and b["ty"] == ty:
                if b["type"] == "gate" and b.get("open", False):
                    return False
                return True
        return False

    def can_build(self, owner: int, kind: str, tx: int, ty: int) -> Tuple[bool, str]:
        if kind not in BUILDINGS or kind == "castle":
            return False, "Нельзя построить это здание"
        if tx < 0 or ty < 0 or tx >= self.map_w or ty >= self.map_h:
            return False, "Вне карты"
        if self._is_tile_occupied(tx, ty):
            return False, "Клетка занята"
        spec = BUILDINGS[kind]
        tile = self.grid[ty][tx]
        allowed = spec.get("allow_terrain", ["grass", "fertile"])
        if tile not in allowed:
            if "forest" in allowed:
                return False, "Ставьте на лес"
            if "stone" in allowed:
                return False, "Ставьте на каменные выходы"
            if "iron" in allowed:
                return False, "Ставьте на железную руду"
            return False, "Нужна равнина или плодородная земля"

        if kind == "tower":
            if not self.has_workshop(owner):
                return False, "Нужен достроенный Инженерный цех"
            if self.get_tower_count(owner) >= self.get_tower_limit(owner):
                return False, f"Лимит башен ({self.get_tower_limit(owner)}) — улучшите Замок"

        near_friendly = any(
            b["owner"] == owner and dist(b["x"], b["y"], tx + 0.5, ty + 0.5) <= BUILD_RADIUS
            for b in self.buildings
        )
        if not near_friendly:
            return False, "Слишком далеко от базы"

        if not self._can_afford(owner, spec["cost"]):
            return False, "Не хватает ресурсов"
        return True, ""

    def place_building(self, owner: int, kind: str, tx: int, ty: int, rot: int = 0) -> Tuple[bool, str]:
        ok, err = self.can_build(owner, kind, tx, ty)
        if not ok:
            return False, err
        self._pay(owner, BUILDINGS[kind]["cost"])
        b = self._spawn_building(owner, kind, tx, ty, built=False)
        b["rot"] = 1 if int(rot) % 2 == 1 else 0
        self.events.append({"t": "build", "x": b["x"], "y": b["y"], "owner": owner})
        return True, ""

    def upgrade_building(self, owner: int, bld_id: int) -> Tuple[bool, str]:
        b = next((x for x in self.buildings if x["id"] == bld_id and x["owner"] == owner), None)
        if not b:
            return False, "Здание не найдено"
        if not b["built"]:
            return False, "Дождитесь конца строительства"
        if b["level"] >= len(BUILDINGS[b["type"]]["hp"]):
            return False, "Максимальный уровень"
        cost = BUILDINGS[b["type"]]["upgrade_cost"][b["level"] - 1]
        if not self._can_afford(owner, cost):
            return False, "Не хватает ресурсов для улучшения"
        self._pay(owner, cost)
        for k, v in cost.items():
            b["total_cost"][k] = b["total_cost"].get(k, 0) + v
        b["level"] += 1
        new_max = float(BUILDINGS[b["type"]]["hp"][b["level"] - 1])
        gain = new_max - b["max_hp"]
        b["max_hp"] = new_max
        b["hp"] = min(new_max, b["hp"] + gain)
        self.events.append({"t": "upgrade", "x": b["x"], "y": b["y"], "owner": owner})
        return True, ""

    def upgrade_batch(self, owner: int, bld_ids: List[int]) -> Tuple[bool, str]:
        id_set = set(bld_ids)
        cands = [
            b for b in self.buildings
            if b["owner"] == owner and b["id"] in id_set and b["built"]
            and b["level"] < len(BUILDINGS[b["type"]]["hp"])
        ]
        if not cands:
            return False, "Нет зданий для улучшения"
        # Upgrade lower-level buildings first (1->2 before 2->3)
        cands.sort(key=lambda b: b["level"])
        upgraded = 0
        for b in cands:
            ok, _ = self.upgrade_building(owner, b["id"])
            if ok:
                upgraded += 1
        if upgraded == 0:
            return False, "Не хватает ресурсов для улучшения"
        return False, f"Улучшено: {upgraded} из {len(cands)}"

    def repair_cost_for(self, b: dict) -> Dict[str, int]:
        if not b["built"] or b["hp"] >= b["max_hp"] - 0.5:
            return {}
        miss = (b["max_hp"] - b["hp"]) / b["max_hp"]
        # 50% of invested resources for a full 0->100% repair
        return {
            k: max(1, int(math.ceil(v * miss * 0.5)))
            for k, v in b["total_cost"].items()
            if v > 0
        }

    def repair_building(self, owner: int, bld_id: int) -> Tuple[bool, str]:
        b = next((x for x in self.buildings if x["id"] == bld_id and x["owner"] == owner), None)
        if not b:
            return False, "Здание не найдено"
        cost = self.repair_cost_for(b)
        if not cost:
            return False, "Ремонт не требуется"
        if not self._can_afford(owner, cost):
            return False, "Не хватает ресурсов на ремонт"
        self._pay(owner, cost)
        b["hp"] = b["max_hp"]
        self.events.append({"t": "repair", "x": b["x"], "y": b["y"], "owner": owner})
        return True, ""

    def demolish_building(self, owner: int, bld_id: int) -> Tuple[bool, str]:
        b = next((x for x in self.buildings if x["id"] == bld_id and x["owner"] == owner), None)
        if not b:
            return False, "Здание не найдено"
        if b["type"] == "castle":
            return False, "Замок нельзя снести"
        # Refund 80% while under construction, 50% after completion
        refund_ratio = 0.5 if b["built"] else 0.8
        for k, v in b["total_cost"].items():
            if v > 0:
                self._add_res(owner, k, math.floor(v * refund_ratio))
        # Refund barracks queue if any
        for ut in b.get("queue", []):
            for k, v in UNIT_SPECS[ut]["cost"].items():
                self._add_res(owner, k, v)
        self.buildings.remove(b)
        self.events.append({"t": "boom", "x": b["x"], "y": b["y"], "owner": owner})
        return True, ""

    def recruit_units(self, owner: int, bld_id: int, utype: str, count: int) -> Tuple[bool, str]:
        b = next((x for x in self.buildings if x["id"] == bld_id and x["owner"] == owner), None)
        if not b or b["type"] not in ("barracks", "workshop") or not b["built"]:
            return False, "Здание не готово"
        if utype not in UNIT_SPECS:
            return False, "Неизвестный тип юнита"
        if b["type"] == "barracks" and utype not in ("infantry", "archer", "healer"):
            return False, "В казарме нанимаются пехота, лучники и лекари"
        if b["type"] == "workshop" and utype not in ("catapult", "engineer"):
            return False, "В цехе собираются катапульты и инженеры"
        count = max(1, min(10, count))
        pop_cost = UNIT_SPECS[utype].get("pop_cost", 1)
        need_pop = pop_cost * count
        avail_pop = self.get_army_cap(owner) - self.get_army_used(owner)
        if avail_pop < pop_cost:
            return False, "Лимит армии достигнут — стройте Дома и Фермы"
        if need_pop > avail_pop:
            return False, f"Не хватает мест в армии (нужно {need_pop}, свободно {avail_pop})"
        unit_cost = UNIT_SPECS[utype]["cost"]
        total_cost = {k: v * count for k, v in unit_cost.items()}
        if not self._can_afford(owner, total_cost):
            return False, "Не хватает ресурсов"
        if len(b["queue"]) + count > 20:
            return False, "Очередь переполнена"
        self._pay(owner, total_cost)
        for _ in range(count):
            b["queue"].append(utype)
        return True, ""

    def recruit_batch(self, owner: int, utype: str, count: int) -> Tuple[bool, str]:
        """Distribute recruiting 1..10 units evenly across all built Barracks/Workshops."""
        if utype not in UNIT_SPECS:
            return False, "Неизвестный тип юнита"
        src_type = "workshop" if utype in ("catapult", "engineer") else "barracks"
        producers = [b for b in self.buildings if b["owner"] == owner and b["built"] and b["type"] == src_type]
        if not producers:
            return False, "Постройте Инженерный цех" if src_type == "workshop" else "Постройте Казарму"
        count = max(1, min(10, count))
        pop_cost = UNIT_SPECS[utype].get("pop_cost", 1)
        need_pop = pop_cost * count
        avail_pop = self.get_army_cap(owner) - self.get_army_used(owner)
        if avail_pop < pop_cost:
            return False, "Лимит армии достигнут — стройте Дома и Фермы"
        if need_pop > avail_pop:
            return False, f"Не хватает мест в армии (нужно {need_pop}, свободно {avail_pop})"
        unit_cost = UNIT_SPECS[utype]["cost"]
        total_cost = {k: v * count for k, v in unit_cost.items()}
        if not self._can_afford(owner, total_cost):
            return False, "Не хватает ресурсов"
        # Ensure total queue capacity
        open_slots = sum(max(0, 20 - len(b["queue"])) for b in producers)
        if open_slots < count:
            return False, "Очереди переполнены"
        self._pay(owner, total_cost)
        for _ in range(count):
            # Pick producer with shortest queue
            target = min((b for b in producers if len(b["queue"]) < 20), key=lambda b: len(b["queue"]))
            target["queue"].append(utype)
        return True, ""

    def cancel_queue(self, owner: int, bld_id: int):
        b = next((x for x in self.buildings if x["id"] == bld_id and x["owner"] == owner), None)
        if not b or not b["queue"]:
            return
        ut = b["queue"].pop()
        cost = UNIT_SPECS[ut]["cost"]
        for k, v in cost.items():
            self._add_res(owner, k, v)
        if not b["queue"]:
            b["train_prog"] = 0.0

    def market_trade(self, owner: int, action: str, res: str, lot: int = MARKET_LOT) -> Tuple[bool, str]:
        if not self.has_market(owner):
            return False, "Постройте Рынок"
        if res not in TRADABLE_KEYS:
            return False, "Этот ресурс не торгуется"
        lot = max(1, min(50, int(lot)))
        mid = self.market_prices[res]
        spread = self.get_market_spread(owner)
        if action == "buy":
            price = math.ceil(mid * (1.0 + spread) * lot)
            if self.resources[owner]["gold"] < price:
                return False, f"Нужно {price} золота"
            cap = self.get_storage_cap(owner)
            if self.get_storage_used(owner) >= cap - 0.1:
                return False, "Склад полон — постройте Склад"
            self.resources[owner]["gold"] -= price
            self._add_res(owner, res, lot)
            # Dynamic demand raises price slightly
            base = BASE_MARKET_PRICES[res]
            self.market_prices[res] = clamp(mid * (1.0 + 0.03 * (lot / 10.0)), base * 0.45, base * 2.4)
            return True, ""
        elif action == "sell":
            if self.resources[owner][res] < lot:
                return False, f"Недостаточно ресурса ({lot})"
            payout = max(1, int(math.floor(mid * (1.0 - spread) * lot)))
            self.resources[owner][res] -= lot
            self.resources[owner]["gold"] += payout
            base = BASE_MARKET_PRICES[res]
            self.market_prices[res] = clamp(mid * (1.0 - 0.03 * (lot / 10.0)), base * 0.45, base * 2.4)
            return True, ""
        return False, "Неверная операция"

    # ------------------------------------------------------------------
    # Pathfinding & Orders
    # ------------------------------------------------------------------

    def find_path(self, sx: float, sy: float, gx: float, gy: float) -> List[Tuple[float, float]]:
        start = (int(clamp(sx, 0, self.map_w - 1)), int(clamp(sy, 0, self.map_h - 1)))
        goal = (int(clamp(gx, 0, self.map_w - 1)), int(clamp(gy, 0, self.map_h - 1)))
        if start == goal:
            return [(gx, gy)]

        if self._is_walk_blocked(goal[0], goal[1]):
            best = None
            best_d = 999.0
            for rad in (1, 2):
                for dx in range(-rad, rad + 1):
                    for dy in range(-rad, rad + 1):
                        nx, ny = goal[0] + dx, goal[1] + dy
                        if not self._is_walk_blocked(nx, ny):
                            d = dist(nx + 0.5, ny + 0.5, sx, sy)
                            if d < best_d:
                                best_d = d
                                best = (nx, ny)
                if best:
                    break
            if best:
                goal = best
            else:
                return [(gx, gy)]

        open_heap = [(0.0, start)]
        came_from: Dict[Tuple[int, int], Tuple[int, int]] = {}
        g_score: Dict[Tuple[int, int], float] = {start: 0.0}
        neighbors = [
            (1, 0, 1.0), (-1, 0, 1.0), (0, 1, 1.0), (0, -1, 1.0),
            (1, 1, 1.41), (-1, 1, 1.41), (1, -1, 1.41), (-1, -1, 1.41),
        ]
        found = False
        visited = 0
        while open_heap and visited < 650:
            visited += 1
            _, cur = heapq.heappop(open_heap)
            if cur == goal:
                found = True
                break
            cx, cy = cur
            for dx, dy, sc in neighbors:
                nx, ny = cx + dx, cy + dy
                if (nx, ny) != goal and self._is_walk_blocked(nx, ny):
                    continue
                if dx != 0 and dy != 0 and (self._is_walk_blocked(cx + dx, cy) or self._is_walk_blocked(cx, cy + dy)):
                    continue
                t = g_score[cur] + sc
                if t < g_score.get((nx, ny), 1e9):
                    came_from[(nx, ny)] = cur
                    g_score[(nx, ny)] = t
                    heapq.heappush(open_heap, (t + dist(nx, ny, goal[0], goal[1]), (nx, ny)))

        if not found:
            return [(gx, gy)]
        path = []
        node = goal
        while node != start:
            path.append((node[0] + 0.5, node[1] + 0.5))
            node = came_from[node]
        path.reverse()
        if path and not self._is_walk_blocked(int(gx), int(gy)):
            path[-1] = (gx, gy)
        return path

    def set_tactic(self, owner: int, squad_ids: List[int], mode: str) -> Tuple[bool, str]:
        sel = [s for s in self.squads if s["owner"] == owner and s["id"] in squad_ids]
        if not sel:
            return False, ""
        if mode in ("tight", "normal", "loose"):
            for s in sel:
                s["formation"] = mode
            # Immediately reform in place around the group's centroid (preserve current stance)
            cx = sum(s["x"] for s in sel) / len(sel)
            cy = sum(s["y"] for s in sel) / len(sel)
            saved_stances = {s["id"]: s.get("stance", "normal") for s in sel}
            self.order_move(owner, squad_ids, cx, cy, attack_move=False)
            for s in sel:
                s["stance"] = saved_stances[s["id"]]
                s["retreating"] = saved_stances[s["id"]] != "attack_move"
            return True, ""
        if mode in ("attack_move", "hold", "stance_normal"):
            st = "normal" if mode == "stance_normal" else mode
            for s in sel:
                s["stance"] = st
                if st == "hold":
                    s["path"] = []
                    s["retreating"] = False
            return True, ""
        return False, "Неизвестный режим"

    def order_move(self, owner: int, squad_ids: List[int], x: float, y: float, attack_move: bool = False):
        x = clamp(x, 0.5, self.map_w - 0.5)
        y = clamp(y, 0.5, self.map_h - 0.5)
        sel = [s for s in self.squads if s["owner"] == owner and s["id"] in squad_ids]
        n = len(sel)
        if not n:
            return
        # Compute movement direction so combat units stand in front and healers/engineers/catapults stand behind
        cx = sum(s["x"] for s in sel) / n
        cy = sum(s["y"] for s in sel) / n
        dx, dy = x - cx, y - cy
        dlen = math.hypot(dx, dy)
        if dlen < 0.05:
            fx, fy = (1.0, 0.0) if owner == 1 else (-1.0, 0.0)
        else:
            fx, fy = dx / dlen, dy / dlen
        # Right-hand perpendicular vector
        rx, ry = -fy, fx

        # Group into tactical rows: front (infantry) -> middle (archers) -> rear (healer/engineer/catapult)
        row_front = [s for s in sel if s["type"] == "infantry"]
        row_mid = [s for s in sel if s["type"] == "archer"]
        row_rear = [s for s in sel if s["type"] in ("healer", "engineer", "catapult")]
        rows = [r for r in (row_front, row_mid, row_rear) if r]

        # Determine spacing from majority formation in selection
        tight_cnt = sum(1 for s in sel if s.get("formation") == "tight")
        loose_cnt = sum(1 for s in sel if s.get("formation") == "loose")
        spacing = 0.26 if tight_cnt > len(sel) / 2 else (0.60 if loose_cnt > len(sel) / 2 else 0.36)
        row_gap = max(0.55, spacing * 1.45)

        total_rows = len(rows)
        for ri, row in enumerate(rows):
            # ri=0 is furthest forward (+fx), last row is furthest back (-fx)
            depth = ((total_rows - 1) / 2.0 - ri) * row_gap
            cols = max(1, math.ceil(math.sqrt(len(row) * 2.2)))
            for i, s in enumerate(row):
                sub_r, sub_c = divmod(i, cols)
                sub_cols = min(cols, len(row) - sub_r * cols)
                lat = (sub_c - (sub_cols - 1) / 2.0) * spacing
                d_extra = -sub_r * spacing * 0.9
                tx = clamp(x + fx * (depth + d_extra) + rx * lat, 0.5, self.map_w - 0.5)
                ty = clamp(y + fy * (depth + d_extra) + ry * lat, 0.5, self.map_h - 0.5)
                s["target_squad"] = None
                s["target_building"] = None
                use_am = attack_move or (s.get("stance") == "attack_move")
                s["retreating"] = not use_am
                if use_am and s.get("stance") != "hold":
                    s["stance"] = "attack_move"
                s["path"] = self.find_path(s["x"], s["y"], tx, ty)

    def order_attack(self, owner: int, squad_ids: List[int], target_id: int, target_kind: str):
        sel = [s for s in self.squads if s["owner"] == owner and s["id"] in squad_ids]
        if not sel:
            return
        for s in sel:
            if s["type"] in ("healer", "engineer"):
                continue
            s["retreating"] = False
            s["path"] = []
            if target_kind == "squad":
                s["target_squad"] = target_id
                s["target_building"] = None
            else:
                if UNIT_SPECS[s["type"]].get("building_mult", 0.0) <= 0.0:
                    continue
                s["target_building"] = target_id
                s["target_squad"] = None

    def handle_action(self, owner: int, msg: dict) -> Optional[dict]:
        t = msg.get("type")
        if t == "rematch":
            if self.state == "finished":
                self.reset_world()
                self.state = "playing"
                return {"type": "rematch_ok"}
            return None
        if self.state != "playing":
            return None

        def _int(val, default=-1) -> int:
            try:
                return int(val)
            except (TypeError, ValueError):
                return default

        def _float(val, default=0.0) -> float:
            try:
                return float(val)
            except (TypeError, ValueError):
                return default

        def _ids(val) -> List[int]:
            if not isinstance(val, list):
                return []
            out = []
            for x in val:
                i = _int(x, -1)
                if i >= 0:
                    out.append(i)
            return out

        err = ""
        ok = True
        if t == "build":
            ok, err = self.place_building(owner, str(msg.get("kind", "")), _int(msg.get("tx")), _int(msg.get("ty")), _int(msg.get("rot", 0), 0))
        elif t == "upgrade":
            ok, err = self.upgrade_building(owner, _int(msg.get("building_id")))
        elif t == "upgrade_batch":
            ok, err = self.upgrade_batch(owner, _ids(msg.get("building_ids", [])))
        elif t == "repair":
            ok, err = self.repair_building(owner, _int(msg.get("building_id")))
        elif t == "demolish":
            ok, err = self.demolish_building(owner, _int(msg.get("building_id")))
        elif t == "recruit":
            ok, err = self.recruit_units(owner, _int(msg.get("building_id")), str(msg.get("unit_type", "infantry")), _int(msg.get("count", 1), 1))
        elif t == "recruit_batch":
            ok, err = self.recruit_batch(owner, str(msg.get("unit_type", "infantry")), _int(msg.get("count", 1), 1))
        elif t == "cancel_queue":
            self.cancel_queue(owner, _int(msg.get("building_id")))
        elif t == "trade":
            ok, err = self.market_trade(owner, str(msg.get("action", "")), str(msg.get("res", "")), _int(msg.get("lot", MARKET_LOT), MARKET_LOT))
        elif t == "set_rally":
            bld = next((x for x in self.buildings if x["id"] == _int(msg.get("building_id")) and x["owner"] == owner and x["type"] in ("barracks", "workshop")), None)
            if bld:
                bld["rally"] = [clamp(_float(msg.get("x")), 0.5, self.map_w - 0.5), clamp(_float(msg.get("y")), 0.5, self.map_h - 0.5)]
        elif t == "toggle_gate":
            bld = next((x for x in self.buildings if x["id"] == _int(msg.get("building_id")) and x["owner"] == owner and x["type"] == "gate" and x["built"]), None)
            if bld:
                bld["open"] = not bld.get("open", False)
            else:
                ok, err = False, "Ворота ещё не готовы"
        elif t == "rotate_bld":
            bld = next((x for x in self.buildings if x["id"] == _int(msg.get("building_id")) and x["owner"] == owner and x["type"] in ("wall", "gate")), None)
            if bld:
                bld["rot"] = 0 if bld.get("rot", 0) else 1
        elif t == "move":
            self.order_move(owner, _ids(msg.get("squad_ids", [])), _float(msg.get("x")), _float(msg.get("y")), bool(msg.get("attack_move", False)))
        elif t == "tactic":
            ok, err = self.set_tactic(owner, _ids(msg.get("squad_ids", [])), str(msg.get("mode", "")))
        elif t == "attack":
            self.order_attack(owner, _ids(msg.get("squad_ids", [])), _int(msg.get("target_id")), str(msg.get("target_kind", "squad")))
        if not ok and err:
            return {"type": "toast", "text": err}
        return None

    # ------------------------------------------------------------------
    # Simulation Step
    # ------------------------------------------------------------------

    def step(self, dt: float):
        if self.state != "playing":
            return

        self.elapsed += dt
        self.econ_timer += dt
        if self.econ_timer >= ECON_INTERVAL:
            self.econ_timer -= ECON_INTERVAL
            self._apply_economy()

        if self.vs_bot or self.coop:
            self.bot_timer -= dt
            if self.bot_timer <= 0:
                self.bot_timer = 1.6 if self.coop else 2.0
                self._step_bot()

        # Precompute combat bonuses per player
        bonuses = {p: self.get_army_bonuses(p) for p in self.player_ids}

        # Buildings: construction, training, defense fire
        for b in self.buildings:
            if b["hit_flash"] > 0:
                b["hit_flash"] = max(0.0, b["hit_flash"] - dt)
            if b["shot_cd"] > 0:
                b["shot_cd"] = max(0.0, b["shot_cd"] - dt)

            if not b["built"]:
                bt = BUILDINGS[b["type"]]["build_time"]
                inc = dt / max(1.0, bt)
                b["build_prog"] = min(1.0, b["build_prog"] + inc)
                b["hp"] = min(b["max_hp"], b["hp"] + b["max_hp"] * 0.8 * inc)
                if b["build_prog"] >= 1.0:
                    b["built"] = True
                    b["hp"] = b["max_hp"]
                    self.events.append({"t": "built", "x": b["x"], "y": b["y"], "owner": b["owner"]})
                continue

            # Barracks / Workshop unit training
            if b["type"] in ("barracks", "workshop") and b["queue"]:
                ut = b["queue"][0]
                spec = UNIT_SPECS[ut]
                spd = BUILDINGS[b["type"]]["train_speed"][b["level"] - 1]
                b["train_prog"] += (dt * spd) / spec["train_time"]
                if b["train_prog"] >= 1.0:
                    b["train_prog"] = 0.0
                    b["queue"].pop(0)
                    self._add_trained_unit(b, ut)

            # Tower / Castle continuous DPS to nearest enemy squad
            if b["type"] in ("tower", "castle"):
                lv = b["level"] - 1
                rng = BUILDINGS[b["type"]]["range"][lv] if isinstance(BUILDINGS[b["type"]]["range"], list) else BUILDINGS[b["type"]]["range"]
                dps = BUILDINGS[b["type"]]["dps"][lv]
                nearest = None
                nd = rng
                for s in self.squads:
                    if self.is_enemy(s["owner"], b["owner"]) and s["hp"] > 0:
                        d = dist(b["x"], b["y"], s["x"], s["y"])
                        if d <= nd:
                            nd = d
                            nearest = s
                if nearest:
                    _, def_b = bonuses[nearest["owner"]]
                    fm_def = 0.15 if nearest.get("formation") == "tight" else 0.0
                    dmg = dps * dt * max(0.25, 1.0 - def_b - fm_def)
                    nearest["hp"] -= dmg
                    nearest["hit_flash"] = 0.14
                    if b["shot_cd"] <= 0:
                        b["shot_cd"] = 0.55 if b["type"] == "tower" else 0.9
                        self.projectiles.append({
                            "x1": b["x"], "y1": b["y"] - 0.2,
                            "x2": nearest["x"], "y2": nearest["y"],
                            "owner": b["owner"], "kind": "bolt" if b["type"] == "tower" else "arrow",
                        })

        # Squads: movement, retreat, auto-attack, continuous DPS
        squad_by_id = {s["id"]: s for s in self.squads}
        bld_by_id = {b["id"]: b for b in self.buildings}

        for s in self.squads:
            spec = UNIT_SPECS[s["type"]]
            if s["hit_flash"] > 0:
                s["hit_flash"] = max(0.0, s["hit_flash"] - dt)
            if s["shot_cd"] > 0:
                s["shot_cd"] = max(0.0, s["shot_cd"] - dt)

            eff_count = self.get_squad_count(s)
            atk_b, _ = bonuses[s["owner"]]
            my_dps = spec["dps_per_unit"] * eff_count * (1.0 + atk_b)

            tgt_s = squad_by_id.get(s["target_squad"]) if s["target_squad"] else None
            tgt_b = bld_by_id.get(s["target_building"]) if s["target_building"] else None
            if s["target_squad"] and (not tgt_s or tgt_s["hp"] <= 0):
                s["target_squad"] = None
                tgt_s = None
            if s["target_building"] and (not tgt_b or tgt_b["hp"] <= 0):
                s["target_building"] = None
                tgt_b = None

            # Support units: Healer & Engineer
            if s["type"] == "healer":
                if s["shot_cd"] <= 0:
                    best_ally = None
                    best_d = spec["range"]
                    for a in self.squads:
                        if self.team_of(a["owner"]) == self.team_of(s["owner"]) and a["type"] in ("infantry", "archer") and 0 < a["hp"] < a["max_hp"] - 0.1:
                            d = dist(s["x"], s["y"], a["x"], a["y"])
                            if d <= best_d:
                                best_d = d
                                best_ally = a
                    if best_ally:
                        best_ally["hp"] = min(best_ally["max_hp"], best_ally["hp"] + spec["heal_rate"] * 0.5)
                        s["shot_cd"] = 0.5
                        s["facing"] = math.atan2(best_ally["y"] - s["y"], best_ally["x"] - s["x"])
                        self.projectiles.append({
                            "x1": s["x"], "y1": s["y"], "x2": best_ally["x"], "y2": best_ally["y"],
                            "owner": s["owner"], "kind": "heal",
                        })
            elif s["type"] == "engineer":
                if s["shot_cd"] <= 0:
                    best_cat = None
                    best_cd = spec["range"]
                    for a in self.squads:
                        if self.team_of(a["owner"]) == self.team_of(s["owner"]) and a["type"] == "catapult" and 0 < a["hp"] < a["max_hp"] - 0.1:
                            d = dist(s["x"], s["y"], a["x"], a["y"])
                            if d <= best_cd:
                                best_cd = d
                                best_cat = a
                    if best_cat:
                        best_cat["hp"] = min(best_cat["max_hp"], best_cat["hp"] + spec["repair_unit_rate"] * 0.5)
                        s["shot_cd"] = 0.5
                        s["facing"] = math.atan2(best_cat["y"] - s["y"], best_cat["x"] - s["x"])
                        self.projectiles.append({
                            "x1": s["x"], "y1": s["y"], "x2": best_cat["x"], "y2": best_cat["y"],
                            "owner": s["owner"], "kind": "repair",
                        })
                    else:
                        best_bld = None
                        best_bd = spec["range"] + 0.4
                        for ob in self.buildings:
                            if self.team_of(ob["owner"]) == self.team_of(s["owner"]) and ob["built"] and 0 < ob["hp"] < ob["max_hp"] - 0.5:
                                d = dist(s["x"], s["y"], ob["x"], ob["y"])
                                if d <= best_bd:
                                    best_bd = d
                                    best_bld = ob
                        if best_bld:
                            best_bld["hp"] = min(best_bld["max_hp"], best_bld["hp"] + spec["repair_bld_rate"] * 0.5)
                            s["shot_cd"] = 0.5
                            s["facing"] = math.atan2(best_bld["y"] - s["y"], best_bld["x"] - s["x"])
                            self.projectiles.append({
                                "x1": s["x"], "y1": s["y"], "x2": best_bld["x"], "y2": best_bld["y"],
                                "owner": s["owner"], "kind": "repair",
                            })

            # Auto-acquire nearest enemy:
            # - hold stance: only within own attack range (never chase!)
            # - attack_move stance: acquire even while marching along path
            # - normal stance: acquire when idle and not retreating
            is_hold = s.get("stance") == "hold"
            is_am = s.get("stance") == "attack_move"
            can_scan = (
                s["type"] not in ("healer", "engineer")
                and not tgt_s
                and not tgt_b
                and (is_am or (not s["retreating"] and not s["path"]))
            )
            if can_scan:
                best_d = spec["range"] if is_hold else spec["aggro_range"]
                for o in self.squads:
                    if self.is_enemy(o["owner"], s["owner"]) and o["hp"] > 0:
                        d = dist(s["x"], s["y"], o["x"], o["y"])
                        if d < best_d:
                            best_d = d
                            tgt_s = o
                if not tgt_s and spec.get("building_mult", 0.0) > 0.0:
                    best_bd = (spec["range"] + 0.55) if is_hold else spec["aggro_range"]
                    for ob in self.buildings:
                        if self.is_enemy(ob["owner"], s["owner"]) and ob["hp"] > 0:
                            d = dist(s["x"], s["y"], ob["x"], ob["y"])
                            if d < best_bd:
                                best_bd = d
                                tgt_b = ob

            move_x = None
            move_y = None

            if tgt_s:
                d = dist(s["x"], s["y"], tgt_s["x"], tgt_s["y"])
                s["facing"] = math.atan2(tgt_s["y"] - s["y"], tgt_s["x"] - s["x"])
                if d <= spec["range"]:
                    _, def_b = bonuses[tgt_s["owner"]]
                    fm_def = 0.15 if tgt_s.get("formation") == "tight" else 0.0
                    tgt_s["hp"] -= my_dps * dt * max(0.25, 1.0 - def_b - fm_def)
                    tgt_s["hit_flash"] = 0.12
                    if s["shot_cd"] <= 0:
                        s["shot_cd"] = 1.6 if s["type"] == "catapult" else (0.55 if s["type"] == "archer" else 0.7)
                        if s["type"] == "catapult":
                            self.projectiles.append({
                                "x1": s["x"], "y1": s["y"], "x2": tgt_s["x"], "y2": tgt_s["y"],
                                "owner": s["owner"], "kind": "boulder",
                            })
                        elif s["type"] == "archer":
                            self.projectiles.append({
                                "x1": s["x"], "y1": s["y"], "x2": tgt_s["x"], "y2": tgt_s["y"],
                                "owner": s["owner"], "kind": "arrow",
                            })
                        else:
                            self.events.append({"t": "hit", "x": tgt_s["x"], "y": tgt_s["y"]})
                elif not is_hold:
                    move_x, move_y = tgt_s["x"], tgt_s["y"]
            elif tgt_b:
                b_mult = (
                    spec.get("gate_mult", spec["building_mult"]) if tgt_b["type"] == "gate" else
                    spec.get("wall_mult", spec["building_mult"]) if tgt_b["type"] == "wall" else
                    spec["building_mult"]
                )
                if b_mult <= 0.0:
                    s["target_building"] = None
                    tgt_b = None
                else:
                    d = dist(s["x"], s["y"], tgt_b["x"], tgt_b["y"])
                    s["facing"] = math.atan2(tgt_b["y"] - s["y"], tgt_b["x"] - s["x"])
                    if d <= spec["range"] + 0.55:
                        tgt_b["hp"] -= my_dps * b_mult * dt
                        tgt_b["hit_flash"] = 0.12
                        if s["shot_cd"] <= 0:
                            s["shot_cd"] = 1.6 if s["type"] == "catapult" else 0.65
                            if s["type"] == "catapult":
                                self.projectiles.append({
                                    "x1": s["x"], "y1": s["y"], "x2": tgt_b["x"], "y2": tgt_b["y"],
                                    "owner": s["owner"], "kind": "boulder",
                                })
                            elif s["type"] == "archer":
                                self.projectiles.append({
                                    "x1": s["x"], "y1": s["y"], "x2": tgt_b["x"], "y2": tgt_b["y"],
                                    "owner": s["owner"], "kind": "arrow",
                                })
                            else:
                                self.events.append({"t": "hit", "x": tgt_b["x"], "y": tgt_b["y"]})
                    elif not is_hold:
                        move_x, move_y = tgt_b["x"], tgt_b["y"]
            elif s["path"]:
                wx, wy = s["path"][0]
                if dist(s["x"], s["y"], wx, wy) < 0.22:
                    s["path"].pop(0)
                    if not s["path"]:
                        s["retreating"] = False
                        wx = wy = None
                    else:
                        wx, wy = s["path"][0]
                move_x, move_y = wx, wy

            vx = vy = 0.0
            if move_x is not None and move_y is not None:
                dx, dy = move_x - s["x"], move_y - s["y"]
                d = math.hypot(dx, dy)
                if d > 0.05:
                    fm_spd = 0.85 if s.get("formation") == "tight" else (1.05 if s.get("formation") == "loose" else 1.0)
                    vx = (dx / d) * spec["speed"] * fm_spd
                    vy = (dy / d) * spec["speed"] * fm_spd
                    s["facing"] = math.atan2(dy, dx)

            # Soft separation (tighter formation)
            sx = sy = 0.0
            for other in self.squads:
                if other is s or other["hp"] <= 0:
                    continue
                odx, ody = s["x"] - other["x"], s["y"] - other["y"]
                od = math.hypot(odx, ody)
                min_d = 0.24
                if 0.001 < od < min_d:
                    push = (min_d - od) / min_d * 1.6
                    sx += (odx / od) * push
                    sy += (ody / od) * push

            nx = clamp(s["x"] + (vx + sx) * dt, 0.35, self.map_w - 0.35)
            ny = clamp(s["y"] + (vy + sy) * dt, 0.35, self.map_h - 0.35)
            if not self._is_walk_blocked(int(nx), int(s["y"])):
                s["x"] = nx
            if not self._is_walk_blocked(int(s["x"]), int(ny)):
                s["y"] = ny

        # Remove dead squads / buildings
        alive_s = []
        for s in self.squads:
            if s["hp"] > 0:
                alive_s.append(s)
            else:
                self.events.append({"t": "death", "x": s["x"], "y": s["y"], "owner": s["owner"]})
        self.squads = alive_s

        alive_b = []
        for b in self.buildings:
            if b["hp"] > 0:
                alive_b.append(b)
            else:
                self.events.append({"t": "boom", "x": b["x"], "y": b["y"], "owner": b["owner"]})
        self.buildings = alive_b

        # Win condition: destroy enemy Castle(s)
        if self.coop:
            human_alive = any(b["owner"] in (1, 2) and b["type"] == "castle" for b in self.buildings)
            boss_alive = any(b["owner"] == 3 and b["type"] == "castle" for b in self.buildings)
            if not human_alive:
                self.state = "finished"
                self.winner = 3
                self.reason = "Оба ваших Замка разрушены"
            elif not boss_alive:
                self.state = "finished"
                self.winner = 1  # Team 1 wins (checked by team on client)
                self.reason = "Замок Босса-бота разрушен!"
        else:
            p1_c = any(b["owner"] == 1 and b["type"] == "castle" for b in self.buildings)
            p2_c = any(b["owner"] == 2 and b["type"] == "castle" for b in self.buildings)
            if not p1_c:
                self.state = "finished"
                self.winner = 2
                self.reason = "Ваш Замок разрушен"
            elif not p2_c:
                self.state = "finished"
                self.winner = 1
                self.reason = "Замок противника разрушен"

    def _add_trained_unit(self, b: dict, utype: str):
        owner = b["owner"]
        # Each trained soldier spawns as its own individual unit (no merging into squads of 5)
        sx, sy = self._find_spawn_spot(b)
        ns = self._spawn_squad(owner, utype, sx, sy, count=1)
        self.events.append({"t": "spawn", "x": ns["x"], "y": ns["y"], "owner": owner})
        rally = b.get("rally")
        if rally:
            self.order_move(owner, [ns["id"]], rally[0], rally[1], attack_move=False)

    def _find_spawn_spot(self, b: dict) -> Tuple[float, float]:
        cx, cy = self.map_w / 2.0, self.map_h / 2.0
        dirs = [(1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, 1), (1, -1), (-1, -1)]
        dirs.sort(key=lambda d: dist(b["x"] + d[0], b["y"] + d[1], cx, cy))
        for dx, dy in dirs:
            tx, ty = b["tx"] + dx, b["ty"] + dy
            if not self._is_walk_blocked(tx, ty):
                return (tx + 0.5 + random.uniform(-0.12, 0.12), ty + 0.5 + random.uniform(-0.12, 0.12))
        return (b["x"], b["y"] + 0.9)

    def _apply_economy(self):
        for owner in self.player_ids:
            tax_mult = 1.7 if (self.coop and owner == self.bot_owner) else 1.0
            self.resources[owner]["gold"] += self.population[owner] * TAX_PER_CITIZEN * tax_mult
            # Food consumption (gates population growth ONLY — never drops pop)
            food_need = self.population[owner] * FOOD_PER_CITIZEN
            r = self.resources[owner]
            if r["food"] >= food_need:
                r["food"] -= food_need
                pop_cap = self.get_pop_cap(owner)
                if self.population[owner] < pop_cap:
                    self.population[owner] = min(float(pop_cap), self.population[owner] + 0.65)
            else:
                r["food"] = max(0.0, r["food"] - food_need * 0.25)

        for b in self.buildings:
            if not b["built"]:
                continue
            spec = BUILDINGS[b["type"]]
            lv = b["level"] - 1
            econ_mult = 1.7 if (self.coop and b["owner"] == self.bot_owner) else 1.0
            if b["type"] == "market":
                self.resources[b["owner"]]["gold"] += spec["gold_rate"][lv] * econ_mult
                continue
            if "prod_res" not in spec:
                continue
            res = spec["prod_res"]
            base_rate = spec["prod_rate"][lv] * econ_mult
            rate = base_rate
            if b["type"] == "farm" and self.grid[b["ty"]][b["tx"]] == "fertile":
                rate *= 1.5
            wb = 0.0
            if b["type"] in ("farm", "lumber", "quarry", "iron_mine"):
                wb = self.get_warehouse_bonus(b["owner"], b["tx"], b["ty"])
            # Deposit depletion for lumber / quarry / iron_mine:
            # - upgrades improve extraction efficiency (yield_mult) without draining faster
            # - warehouse aura is pure bonus output (no extra deposit drain)
            if b["type"] in ("lumber", "quarry", "iron_mine"):
                key = (b["tx"], b["ty"])
                ym = DEPOSIT_YIELD_MULT[lv]
                if key in self.deposits:
                    left = self.deposits[key]
                    if left <= 0.0:
                        rate = base_rate * DEPLETED_RATE_MULT * ym * (1.0 + wb)
                    else:
                        actual_drain = min(left, base_rate)
                        self.deposits[key] = max(0.0, left - actual_drain)
                        rate = actual_drain * ym * (1.0 + wb)
                else:
                    rate = base_rate * ym * (1.0 + wb)
            elif wb > 0:
                rate *= (1.0 + wb)
            iron_cost = spec.get("iron_per_unit", 0.0)
            if iron_cost > 0:
                need = rate * iron_cost
                if self.resources[b["owner"]]["iron"] >= need:
                    self.resources[b["owner"]]["iron"] -= need
                    self._add_res(b["owner"], res, rate)
            else:
                self._add_res(b["owner"], res, rate)

        # Armory & Blacksmith iron upkeep (if iron hits 0, bonuses are halved)
        for owner in self.player_ids:
            need_iron = 0.0
            for b in self.buildings:
                if b["owner"] == owner and b["built"] and b["type"] in ("armory", "blacksmith"):
                    need_iron += BUILDINGS[b["type"]]["iron_upkeep"][b["level"] - 1]
            if need_iron > 0:
                if self.resources[owner]["iron"] >= need_iron:
                    self.resources[owner]["iron"] -= need_iron
                    self.low_iron[owner] = False
                else:
                    self.resources[owner]["iron"] = 0.0
                    self.low_iron[owner] = True
            else:
                self.low_iron[owner] = False

        # Army upkeep (no unit death spiral — low gold halves combat bonuses)
        for owner in self.player_ids:
            ug, uw = self.get_army_upkeep(owner)
            r = self.resources[owner]
            if r["gold"] >= ug:
                r["gold"] -= ug
                self.low_gold[owner] = False
            else:
                r["gold"] = 0.0
                self.low_gold[owner] = ug > 0.01
            if uw > 0:
                r["wood"] = max(0.0, r["wood"] - uw)

        # Gentle market price drift back toward equilibrium
        for k, base in BASE_MARKET_PRICES.items():
            self.market_prices[k] += (base - self.market_prices[k]) * 0.025

    # ------------------------------------------------------------------
    # Simple Test Bot (Player 2)
    # ------------------------------------------------------------------

    def _step_bot(self):
        owner = self.bot_owner
        castle = next((b for b in self.buildings if b["owner"] == owner and b["type"] == "castle"), None)
        if not castle:
            return
        enemy_castles = [b for b in self.buildings if self.is_enemy(b["owner"], owner) and b["type"] == "castle"]
        enemy_c = min(enemy_castles, key=lambda ec: dist(ec["x"], ec["y"], castle["x"], castle["y"])) if enemy_castles else None
        my_b = [b for b in self.buildings if b["owner"] == owner]
        counts = {}
        for b in my_b:
            counts[b["type"]] = counts.get(b["type"], 0) + 1

        def find_spot(kind: str, prefer_fertile: bool = False) -> Optional[Tuple[int, int]]:
            cands = []
            rad = 7 if self.coop else 6
            for ty in range(max(0, castle["ty"] - rad), min(self.map_h, castle["ty"] + rad + 1)):
                for tx in range(max(0, castle["tx"] - rad), min(self.map_w, castle["tx"] + rad + 1)):
                    ok, _ = self.can_build(owner, kind, tx, ty)
                    if not ok:
                        continue
                    score = dist(tx + 0.5, ty + 0.5, castle["x"], castle["y"])
                    if prefer_fertile and self.grid[ty][tx] == "fertile":
                        score -= 4.0
                    cands.append((score, tx, ty))
            if not cands:
                return None
            cands.sort()
            return (cands[0][1], cands[0][2])

        build_plan = (
            [
                ("lumber", 3), ("quarry", 2), ("farm", 3), ("iron_mine", 2),
                ("house", 4), ("warehouse", 2), ("market", 1),
                ("barracks", 2), ("armory", 2), ("blacksmith", 2),
                ("workshop", 1), ("tower", 4),
            ]
            if self.coop
            else [
                ("lumber", 2), ("quarry", 1), ("farm", 2), ("iron_mine", 1),
                ("house", 2), ("barracks", 1), ("armory", 1), ("blacksmith", 1),
                ("warehouse", 1), ("workshop", 1), ("tower", 2),
            ]
        )

        placed = False
        for kind, target_n in build_plan:
            if counts.get(kind, 0) < target_n:
                spot = find_spot(kind, prefer_fertile=(kind == "farm"))
                if spot:
                    ok, _ = self.place_building(owner, kind, spot[0], spot[1])
                    if ok:
                        placed = True
                        break

        # Boss bot also upgrades economy, houses, barracks, workshop, towers & castle
        if self.coop and not placed:
            up_order = ("lumber", "quarry", "iron_mine", "farm", "house", "barracks", "workshop", "armory", "blacksmith", "tower", "castle")
            for utype in up_order:
                cands = [b for b in my_b if b["type"] == utype and b["built"] and b["level"] < len(BUILDINGS[utype]["hp"])]
                cands.sort(key=lambda b: b["level"])
                if cands:
                    ok, _ = self.upgrade_building(owner, cands[0]["id"])
                    if ok:
                        break

        my_s = [s for s in self.squads if s["owner"] == owner]
        for b in my_b:
            if b["type"] == "barracks" and b["built"] and len(b["queue"]) < (4 if self.coop else 3):
                roll = random.random()
                if self.coop and roll < 0.14 and sum(1 for s in my_s if s["type"] == "healer") < 3:
                    ut = "healer"
                elif roll < 0.42:
                    ut = "archer"
                else:
                    ut = "infantry"
                self.recruit_units(owner, b["id"], ut, 2 if self.coop else 1)
            elif b["type"] == "workshop" and b["built"] and len(b["queue"]) < (2 if self.coop else 1):
                max_cats = 4 if self.coop else 2
                if self.coop and sum(1 for s in my_s if s["type"] == "engineer") < 2 and random.random() < 0.35:
                    self.recruit_units(owner, b["id"], "engineer", 1)
                elif sum(1 for s in my_s if s["type"] == "catapult") < max_cats:
                    self.recruit_units(owner, b["id"], "catapult", 1)

        # Defend base or launch wave
        threats = [s for s in self.squads if self.is_enemy(s["owner"], owner) and dist(s["x"], s["y"], castle["x"], castle["y"]) < 10.5]
        if threats and my_s:
            fighters = [s["id"] for s in my_s if s["type"] not in ("healer", "engineer")]
            if fighters:
                self.order_attack(owner, fighters, threats[0]["id"], "squad")
        elif enemy_c and len(my_s) >= (12 if self.coop else 8):
            idle = [s["id"] for s in my_s if not s["path"] and not s["target_squad"] and not s["target_building"]]
            if idle:
                self.order_move(owner, idle, enemy_c["x"], enemy_c["y"], attack_move=True)

    def _vision_sources(self, viewer: int) -> List[Tuple[float, float, float]]:
        sources: List[Tuple[float, float, float]] = []
        vteam = self.team_of(viewer)
        for b in self.buildings:
            if self.team_of(b["owner"]) == vteam:
                r = VISION_CASTLE if b["type"] == "castle" else (VISION_TOWER if b["type"] == "tower" else VISION_BUILDING)
                sources.append((b["x"], b["y"], r))
        for s in self.squads:
            if self.team_of(s["owner"]) == vteam:
                r = (
                    VISION_CATAPULT if s["type"] == "catapult" else
                    VISION_ARCHER if s["type"] == "archer" else
                    VISION_HEALER if s["type"] == "healer" else
                    VISION_ENGINEER if s["type"] == "engineer" else
                    VISION_INFANTRY
                )
                sources.append((s["x"], s["y"], r))
        return sources

    def _is_visible_to(self, sources: List[Tuple[float, float, float]], x: float, y: float) -> bool:
        for sx, sy, sr in sources:
            if (x - sx) * (x - sx) + (y - sy) * (y - sy) <= sr * sr:
                return True
        return False

    def build_snapshot(self, viewer: Optional[int] = None, clear_events: bool = True) -> dict:
        players = (viewer,) if viewer in self.player_ids else self.player_ids
        sources = self._vision_sources(viewer) if viewer in self.player_ids else None
        bonuses_map = {}
        for p in players:
            bp = self.get_army_bonuses(p)
            bonuses_map[str(p)] = [int(round(bp[0] * 100)), int(round(bp[1] * 100))]

        vis_buildings = []
        for b in self.buildings:
            if viewer in self.player_ids and self.is_enemy(b["owner"], viewer) and not self._is_visible_to(sources, b["x"], b["y"]):
                continue
            is_dep = 0
            res_left = None
            if b["type"] in ("lumber", "quarry", "iron_mine"):
                d_left = self.deposits.get((b["tx"], b["ty"]))
                if d_left is not None:
                    is_dep = 1 if d_left <= 0.0 else 0
                    if viewer is None or b["owner"] == viewer:
                        res_left = int(math.ceil(d_left))
            vis_buildings.append({
                "id": b["id"],
                "o": b["owner"],
                "t": b["type"],
                "tx": b["tx"],
                "ty": b["ty"],
                "lv": b["level"],
                "hp": int(round(b["hp"])),
                "mhp": int(round(b["max_hp"])),
                "bp": round(b["build_prog"], 2),
                "ok": 1 if b["built"] else 0,
                "q": b["queue"] if (viewer is None or b["owner"] == viewer) else [],
                "tp": round(b["train_prog"], 2) if (viewer is None or b["owner"] == viewer) else 0.0,
                "f": 1 if b["hit_flash"] > 0 else 0,
                "rc": self.repair_cost_for(b) if (viewer is None or b["owner"] == viewer) else {},
                "dep": is_dep,
                "dl": res_left,
                "op": 1 if (b["type"] == "gate" and b.get("open", False)) else 0,
                "rot": 1 if b.get("rot", 0) else 0,
                "rp": [round(b["rally"][0], 2), round(b["rally"][1], 2)] if (b.get("rally") and (viewer is None or b["owner"] == viewer)) else None,
            })

        vis_squads = []
        for s in self.squads:
            if viewer in self.player_ids and self.is_enemy(s["owner"], viewer) and not self._is_visible_to(sources, s["x"], s["y"]):
                continue
            vis_squads.append({
                "id": s["id"],
                "o": s["owner"],
                "t": s["type"],
                "x": round(s["x"], 2),
                "y": round(s["y"], 2),
                "hp": round(s["hp"], 1),
                "mhp": round(s["max_hp"], 1),
                "n": self.get_squad_count(s),
                "f": 1 if s["hit_flash"] > 0 else 0,
                "a": round(s["facing"], 2),
                "fm": s.get("formation", "normal"),
                "st": s.get("stance", "normal"),
            })

        vis_proj = [
            pr for pr in self.projectiles
            if sources is None or self._is_visible_to(sources, pr["x1"], pr["y1"]) or self._is_visible_to(sources, pr["x2"], pr["y2"])
        ]
        vis_ev = [
            ev for ev in self.events
            if sources is None or ev.get("owner") == viewer or self._is_visible_to(sources, ev.get("x", 0), ev.get("y", 0))
        ]

        snap = {
            "type": "state",
            "room": self.code,
            "status": self.state,
            "vs_bot": self.vs_bot,
            "coop": self.coop,
            "teams": {str(k): v for k, v in self.teams.items()},
            "elapsed": round(self.elapsed, 1),
            "winner": self.winner,
            "reason": self.reason,
            "reconnect_wait": bool(self.disconnected_at and self.state == "playing" and not self.vs_bot),
            "resources": {
                str(p): {k: int(math.floor(v)) for k, v in self.resources[p].items()}
                for p in players
            },
            "storage": {
                str(p): int(self.get_storage_cap(p)) for p in players
            },
            "pop": {
                str(p): [int(math.floor(self.population[p])), self.get_pop_cap(p)]
                for p in players
            },
            "army": {
                str(p): [self.get_army_used(p), self.get_army_cap(p)]
                for p in players
            },
            "bonuses": bonuses_map,
            "towers": {
                str(p): [self.get_tower_count(p), self.get_tower_limit(p)]
                for p in players
            },
            "upkeep": {
                str(p): round(self.get_army_upkeep(p)[0], 2) for p in players
            },
            "low_gold": {
                str(p): bool(self.low_gold.get(p, False)) for p in players
            },
            "low_iron": {
                str(p): bool(self.low_iron.get(p, False)) for p in players
            },
            "market": {k: round(v, 2) for k, v in self.market_prices.items()},
            "buildings": vis_buildings,
            "squads": vis_squads,
            "proj": vis_proj,
            "ev": vis_ev,
        }
        if clear_events:
            self.projectiles = []
            self.events = []
        return snap


# ---------------------------------------------------------------------------
# Room Registry & Main Loop
# ---------------------------------------------------------------------------

rooms: Dict[str, GameRoom] = {}


async def broadcast(room: GameRoom, payload: Optional[dict] = None):
    dead = []
    if payload is None:
        items = list(room.clients.items())
        for idx, (pid, client) in enumerate(items):
            if client.closed:
                dead.append(pid)
            else:
                clear = idx == len(items) - 1
                await client.send_json(room.build_snapshot(viewer=pid, clear_events=clear))
        if not items:
            room.projectiles = []
            room.events = []
    else:
        for pid, client in list(room.clients.items()):
            if client.closed:
                dead.append(pid)
            else:
                await client.send_json(payload)
    for pid in dead:
        room.clients.pop(pid, None)


async def game_loop():
    last = time.perf_counter()
    while True:
        await asyncio.sleep(TICK_DT)
        now = time.perf_counter()
        dt = min(0.1, now - last)
        last = now
        empty = []
        for code, room in list(rooms.items()):
            for pid, c in list(room.clients.items()):
                if c.closed:
                    del room.clients[pid]
                    if room.state == "playing" and not room.vs_bot and pid not in room.disconnected_at:
                        room.disconnected_at[pid] = time.time()
            # Check reconnect grace timeout for 1x1 matches
            if room.state == "playing" and not room.vs_bot and room.disconnected_at:
                for dpid, dat in list(room.disconnected_at.items()):
                    if time.time() - dat >= RECONNECT_GRACE:
                        room.state = "finished"
                        room.winner = 2 if dpid == 1 else 1
                        room.reason = "Соперник не вернулся в игру"
                        room.disconnected_at.clear()
                        await broadcast(room)
                        break
            if not room.clients:
                if time.time() - room.created_at > 60 and not room.disconnected_at:
                    empty.append(code)
                continue
            if room.state == "playing" and not room.disconnected_at:
                room.step(dt)
            if now - room.last_broadcast >= BROADCAST_INTERVAL:
                room.last_broadcast = now
                await broadcast(room)
        for code in empty:
            rooms.pop(code, None)


# ---------------------------------------------------------------------------
# HTTP & WebSocket Server
# ---------------------------------------------------------------------------

def make_http_response(status: str, content_type: str, body: bytes) -> bytes:
    headers = [
        f"HTTP/1.1 {status}",
        f"Content-Type: {content_type}",
        f"Content-Length: {len(body)}",
        "Cache-Control: no-store",
        "Connection: close",
        "",
        "",
    ]
    return "\r\n".join(headers).encode("ascii") + body


async def handle_ws(client: WebSocketClient):
    try:
        while not client.closed:
            msg = await client.recv_json()
            if msg is None:
                break
            mtype = msg.get("type")

            if mtype == "create_room":
                vs_bot = bool(msg.get("vs_bot", False))
                coop = bool(msg.get("coop", False))
                if coop:
                    vs_bot = False
                code = generate_room_code()
                while code in rooms:
                    code = generate_room_code()
                room = GameRoom(code, vs_bot=vs_bot, coop=coop)
                room.clients[1] = client
                tok = hashlib.sha256(f"{code}:1:{time.time()}:{random.random()}".encode()).hexdigest()[:16]
                room.reconnect_tokens[1] = tok
                client.room_code = code
                client.player_id = 1
                rooms[code] = room
                if vs_bot:
                    room.state = "playing"
                await client.send_json({
                    "type": "joined",
                    "room": code,
                    "player_id": 1,
                    "token": tok,
                    "vs_bot": vs_bot,
                    "coop": coop,
                    "team": room.team_of(1),
                    "map_w": room.map_w,
                    "map_h": room.map_h,
                    "grid": room.grid,
                    "buildings_meta": BUILDINGS,
                    "units_meta": UNIT_SPECS,
                    "build_radius": BUILD_RADIUS,
                    "market_spread": MARKET_SPREAD,
                    "market_lot": MARKET_LOT,
                    "vision": {
                        "castle": VISION_CASTLE,
                        "tower": VISION_TOWER,
                        "building": VISION_BUILDING,
                        "infantry": VISION_INFANTRY,
                        "archer": VISION_ARCHER,
                        "healer": VISION_HEALER,
                        "engineer": VISION_ENGINEER,
                        "catapult": VISION_CATAPULT,
                    },
                })
                await broadcast(room)

            elif mtype == "join_room":
                code = str(msg.get("room", "")).strip().upper()
                req_tok = str(msg.get("token", "")).strip()
                room = rooms.get(code)
                if not room:
                    await client.send_json({"type": "error", "text": f"Комната {code} не найдена"})
                    continue
                if room.vs_bot:
                    await client.send_json({"type": "error", "text": "Это одиночная комната с ботом"})
                    continue
                # Check reconnect token first
                reconn_pid = None
                if req_tok:
                    for p_id, saved_tok in room.reconnect_tokens.items():
                        if saved_tok == req_tok and (p_id not in room.clients or room.clients[p_id].closed):
                            reconn_pid = p_id
                            break
                if reconn_pid is not None:
                    pid = reconn_pid
                    tok = req_tok
                    room.disconnected_at.pop(pid, None)
                    await broadcast(room, {"type": "toast", "text": "Соперник вернулся в игру!"})
                else:
                    if 1 in room.clients and not room.clients[1].closed and 2 in room.clients and not room.clients[2].closed:
                        await client.send_json({"type": "error", "text": "Комната уже заполнена"})
                        continue
                    pid = 1 if (1 not in room.clients or room.clients[1].closed) else 2
                    tok = hashlib.sha256(f"{code}:{pid}:{time.time()}:{random.random()}".encode()).hexdigest()[:16]
                    room.reconnect_tokens[pid] = tok
                    room.disconnected_at.pop(pid, None)
                room.clients[pid] = client
                client.room_code = code
                client.player_id = pid
                if len(room.clients) >= 2 and room.state == "waiting":
                    room.state = "playing"
                await client.send_json({
                    "type": "joined",
                    "room": code,
                    "player_id": pid,
                    "token": tok,
                    "vs_bot": False,
                    "coop": room.coop,
                    "team": room.team_of(pid),
                    "map_w": room.map_w,
                    "map_h": room.map_h,
                    "grid": room.grid,
                    "buildings_meta": BUILDINGS,
                    "units_meta": UNIT_SPECS,
                    "build_radius": BUILD_RADIUS,
                    "market_spread": MARKET_SPREAD,
                    "market_lot": MARKET_LOT,
                    "vision": {
                        "castle": VISION_CASTLE,
                        "tower": VISION_TOWER,
                        "building": VISION_BUILDING,
                        "infantry": VISION_INFANTRY,
                        "archer": VISION_ARCHER,
                        "healer": VISION_HEALER,
                        "engineer": VISION_ENGINEER,
                        "catapult": VISION_CATAPULT,
                    },
                })
                await broadcast(room)

            elif client.room_code and client.player_id:
                room = rooms.get(client.room_code)
                if room:
                    reply = room.handle_action(client.player_id, msg)
                    if reply:
                        await client.send_json(reply)
    finally:
        if client.room_code and client.player_id:
            room = rooms.get(client.room_code)
            if room and room.clients.get(client.player_id) is client:
                del room.clients[client.player_id]
                if room.state == "playing" and not room.vs_bot:
                    room.disconnected_at[client.player_id] = time.time()
                    await broadcast(room, {"type": "toast", "text": f"Соперник отключился · ожидание {int(RECONNECT_GRACE)}с..."})
                    await broadcast(room)
        await client.close()


async def handle_connection(reader: asyncio.StreamReader, writer: asyncio.StreamWriter):
    try:
        raw_req = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), timeout=10.0)
    except Exception:
        writer.close()
        return

    lines = raw_req.decode("latin-1", errors="replace").split("\r\n")
    parts = lines[0].split(" ") if lines else []
    if len(parts) < 2:
        writer.close()
        return
    path = urllib.parse.urlparse(parts[1]).path
    headers = {}
    for line in lines[1:]:
        if ":" in line:
            k, v = line.split(":", 1)
            headers[k.strip().lower()] = v.strip()

    if path == "/ws" and headers.get("upgrade", "").lower() == "websocket":
        key = headers.get("sec-websocket-key", "")
        if not key:
            writer.write(make_http_response("400 Bad Request", "text/plain", b"Missing WS key"))
            await writer.drain()
            writer.close()
            return
        accept = base64.b64encode(hashlib.sha1((key + WS_GUID).encode("ascii")).digest()).decode("ascii")
        resp = (
            "HTTP/1.1 101 Switching Protocols\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            f"Sec-WebSocket-Accept: {accept}\r\n\r\n"
        ).encode("ascii")
        writer.write(resp)
        await writer.drain()
        await handle_ws(WebSocketClient(reader, writer))
        return

    if path == "/":
        path = "/index.html"
    file_path = (PUBLIC_DIR / path.lstrip("/")).resolve()
    if not str(file_path).startswith(str(PUBLIC_DIR.resolve())) or not file_path.is_file():
        writer.write(make_http_response("404 Not Found", "text/plain; charset=utf-8", b"Not found"))
        await writer.drain()
        writer.close()
        return

    mime, _ = mimetypes.guess_type(str(file_path))
    if file_path.suffix == ".js":
        mime = "application/javascript"
    elif file_path.suffix == ".css":
        mime = "text/css"
    elif file_path.suffix == ".html":
        mime = "text/html"
    ctype = f"{mime or 'application/octet-stream'}; charset=utf-8" if (mime or "").startswith(("text/", "application/javascript")) else (mime or "application/octet-stream")
    writer.write(make_http_response("200 OK", ctype, file_path.read_bytes()))
    await writer.drain()
    writer.close()


async def main():
    server = await asyncio.start_server(handle_connection, HOST, PORT)
    print(f"ANABASIS server running at http://localhost:{PORT}")
    asyncio.create_task(game_loop())
    async with server:
        await server.serve_forever()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("\nServer stopped.")
