// Створено скриптом art/build_map.py — не редагуй вручну.
// Розміри карти, плитки й де на карті кожна зона та ділянка ([x, y, ширина, висота]).

export const MAP = {
  "width": 6354,
  "height": 3552,
  "zoneWidth": 1536,
  "zoneHeight": 1024,
  "tile": 1024,
  "levels": {
    "low": {
      "scale": 0.5,
      "columns": 4,
      "rows": 2
    },
    "high": {
      "scale": 1.0,
      "columns": 7,
      "rows": 4
    }
  },
  "objects": [
    "api-bees",
    "api-clover",
    "api-flowers",
    "api-gloves",
    "api-hive",
    "api-honey-jar",
    "beds-beehive",
    "beds-center",
    "beds-daisies",
    "beds-roses",
    "beds-sunflowers",
    "beds-tulips",
    "gate-arch",
    "gate-door",
    "gate-lantern",
    "gate-mailbox",
    "gate-sign",
    "gazebo-books",
    "gazebo-candles",
    "gazebo-chairs",
    "gazebo-chime",
    "gazebo-house",
    "gazebo-plant",
    "gazebo-teapot",
    "gh-cactus",
    "gh-eggplant",
    "gh-grapes",
    "gh-lemon",
    "gh-pepper",
    "gh-seedlings",
    "gh-strawberry",
    "gh-thermometer",
    "herb-balm",
    "herb-butterflies",
    "herb-dill",
    "herb-labels",
    "herb-ladybug",
    "herb-lavender",
    "herb-mint",
    "home-cat",
    "home-dog",
    "home-house",
    "home-kite",
    "home-rainbow",
    "orch-apple",
    "orch-blueberry",
    "orch-cherry",
    "orch-peach",
    "orch-pear",
    "orch-squirrel",
    "pantry-barrel",
    "pantry-baskets",
    "pantry-bread",
    "pantry-cans",
    "pantry-cheese",
    "pantry-garlic",
    "pantry-honey",
    "pantry-potatoes",
    "pond-boat",
    "pond-ducks",
    "pond-fish",
    "pond-frog",
    "pond-lilies",
    "pond-reeds",
    "pond-snail",
    "pond-stones",
    "veg-barrel",
    "veg-cabbage",
    "veg-carrots",
    "veg-corn",
    "veg-cucumbers",
    "veg-pumpkin",
    "veg-tomatoes",
    "ws-gear",
    "ws-hammer",
    "ws-ladder",
    "ws-saw",
    "ws-screwdriver",
    "ws-toolbox",
    "ws-wrench"
  ],
  "zones": [
    {
      "x": 420,
      "y": 420,
      "spots": {
        "gate-sign": [
          858,
          829,
          312,
          156
        ],
        "gate-lantern": [
          1525,
          846,
          320,
          156
        ],
        "gate-mailbox": [
          825,
          1165,
          372,
          188
        ],
        "gate-arch": [
          1498,
          1189,
          364,
          188
        ],
        "gate-door": [
          1178,
          989,
          344,
          168
        ]
      }
    },
    {
      "x": 1746,
      "y": 420,
      "spots": {
        "beds-roses": [
          2078,
          835,
          312,
          180
        ],
        "beds-beehive": [
          2325,
          649,
          304,
          184
        ],
        "beds-tulips": [
          2773,
          663,
          292,
          168
        ],
        "beds-sunflowers": [
          2239,
          1124,
          336,
          208
        ],
        "beds-daisies": [
          2737,
          1139,
          320,
          204
        ],
        "beds-center": [
          2965,
          868,
          308,
          176
        ]
      }
    },
    {
      "x": 3072,
      "y": 420,
      "spots": {
        "veg-barrel": [
          3836,
          668,
          364,
          188
        ],
        "veg-carrots": [
          3434,
          762,
          368,
          192
        ],
        "veg-corn": [
          4240,
          762,
          364,
          188
        ],
        "veg-tomatoes": [
          3415,
          1028,
          384,
          204
        ],
        "veg-cucumbers": [
          3838,
          922,
          396,
          196
        ],
        "veg-cabbage": [
          3837,
          1199,
          436,
          216
        ],
        "veg-pumpkin": [
          4263,
          1029,
          384,
          204
        ]
      }
    },
    {
      "x": 4398,
      "y": 420,
      "spots": {
        "gazebo-chime": [
          5157,
          564,
          308,
          140
        ],
        "gazebo-chairs": [
          4769,
          644,
          316,
          152
        ],
        "gazebo-teapot": [
          5553,
          645,
          308,
          152
        ],
        "gazebo-house": [
          4671,
          891,
          304,
          156
        ],
        "gazebo-books": [
          4811,
          1200,
          388,
          200
        ],
        "gazebo-plant": [
          5655,
          891,
          312,
          160
        ],
        "gazebo-candles": [
          5504,
          1201,
          376,
          200
        ]
      }
    },
    {
      "x": 4398,
      "y": 1264,
      "spots": {
        "gh-thermometer": [
          4654,
          1625,
          240,
          128
        ],
        "gh-seedlings": [
          4829,
          1505,
          236,
          120
        ],
        "gh-cactus": [
          5703,
          1583,
          240,
          124
        ],
        "gh-pepper": [
          5746,
          1756,
          260,
          140
        ],
        "gh-strawberry": [
          4676,
          1792,
          268,
          136
        ],
        "gh-lemon": [
          4814,
          1960,
          272,
          140
        ],
        "gh-eggplant": [
          5351,
          2052,
          272,
          148
        ],
        "gh-grapes": [
          5568,
          1915,
          268,
          140
        ]
      }
    },
    {
      "x": 3072,
      "y": 1264,
      "spots": {
        "pond-lilies": [
          4040,
          1438,
          264,
          140
        ],
        "pond-ducks": [
          3632,
          1439,
          264,
          144
        ],
        "pond-fish": [
          4070,
          2059,
          288,
          172
        ],
        "pond-boat": [
          3602,
          2058,
          296,
          172
        ],
        "pond-frog": [
          3374,
          1590,
          264,
          148
        ],
        "pond-reeds": [
          4298,
          1591,
          264,
          148
        ],
        "pond-snail": [
          3315,
          1895,
          280,
          160
        ],
        "pond-stones": [
          4358,
          1896,
          276,
          160
        ]
      }
    },
    {
      "x": 1746,
      "y": 1264,
      "spots": {
        "pantry-baskets": [
          2015,
          1598,
          228,
          136
        ],
        "pantry-honey": [
          2196,
          1750,
          248,
          148
        ],
        "pantry-cans": [
          2812,
          1747,
          252,
          148
        ],
        "pantry-cheese": [
          3027,
          1588,
          228,
          132
        ],
        "pantry-bread": [
          1992,
          1988,
          264,
          156
        ],
        "pantry-potatoes": [
          2319,
          2090,
          268,
          160
        ],
        "pantry-garlic": [
          2519,
          1904,
          260,
          152
        ],
        "pantry-barrel": [
          3036,
          1973,
          264,
          156
        ]
      }
    },
    {
      "x": 420,
      "y": 1264,
      "spots": {
        "ws-hammer": [
          753,
          1698,
          264,
          144
        ],
        "ws-saw": [
          1149,
          1765,
          256,
          144
        ],
        "ws-wrench": [
          1556,
          1780,
          256,
          144
        ],
        "ws-toolbox": [
          896,
          1882,
          260,
          144
        ],
        "ws-screwdriver": [
          631,
          1993,
          256,
          148
        ],
        "ws-gear": [
          1667,
          2020,
          256,
          148
        ],
        "ws-ladder": [
          1331,
          1957,
          260,
          148
        ]
      }
    },
    {
      "x": 420,
      "y": 2108,
      "spots": {
        "herb-mint": [
          818,
          2361,
          264,
          180
        ],
        "herb-balm": [
          1208,
          2314,
          256,
          172
        ],
        "herb-lavender": [
          1606,
          2398,
          264,
          184
        ],
        "herb-labels": [
          1174,
          2576,
          272,
          184
        ],
        "herb-dill": [
          745,
          2780,
          280,
          196
        ],
        "herb-ladybug": [
          1619,
          2766,
          288,
          196
        ],
        "herb-butterflies": [
          1170,
          2884,
          292,
          200
        ]
      }
    },
    {
      "x": 1746,
      "y": 2108,
      "spots": {
        "api-hive": [
          2281,
          2595,
          328,
          172
        ],
        "api-bees": [
          2076,
          2408,
          316,
          160
        ],
        "api-flowers": [
          2891,
          2397,
          312,
          156
        ],
        "api-honey-jar": [
          2115,
          2859,
          344,
          180
        ],
        "api-gloves": [
          2821,
          2607,
          324,
          176
        ],
        "api-clover": [
          2848,
          2867,
          340,
          180
        ]
      }
    },
    {
      "x": 3072,
      "y": 2108,
      "spots": {
        "orch-apple": [
          3481,
          2534,
          308,
          176
        ],
        "orch-pear": [
          3661,
          2342,
          296,
          168
        ],
        "orch-cherry": [
          4073,
          2319,
          292,
          164
        ],
        "orch-peach": [
          3475,
          2795,
          316,
          184
        ],
        "orch-blueberry": [
          4026,
          2793,
          320,
          196
        ],
        "orch-squirrel": [
          4143,
          2550,
          316,
          176
        ]
      }
    },
    {
      "x": 4398,
      "y": 2108,
      "spots": {
        "home-house": [
          5148,
          2354,
          484,
          272
        ],
        "home-dog": [
          4860,
          2825,
          356,
          208
        ],
        "home-cat": [
          5461,
          2857,
          352,
          200
        ],
        "home-kite": [
          5601,
          2597,
          312,
          168
        ],
        "home-rainbow": [
          4741,
          2501,
          348,
          188
        ]
      }
    }
  ]
} as const;
