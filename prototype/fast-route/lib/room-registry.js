export const roomRegistry = {
  "l-living@1": {
    "layout": {
      "schemaVersion": 1,
      "roomId": "l-living",
      "version": 1,
      "units": "m",
      "label": "L 形客廳・驗收範例",
      "height": 2.8,
      "floor": [
        [
          -2.5,
          -2
        ],
        [
          0.9,
          -2
        ],
        [
          0.9,
          -0.6
        ],
        [
          2.5,
          -0.6
        ],
        [
          2.5,
          2
        ],
        [
          -2.5,
          2
        ]
      ],
      "walls": [
        {
          "id": "wall-0",
          "thickness": 0.12,
          "openings": [
            {
              "id": "window-1",
              "kind": "window",
              "from": 0.5,
              "to": 0.86,
              "sill": 0.9,
              "head": 2.35
            }
          ]
        },
        {
          "id": "wall-1",
          "thickness": 0.12,
          "openings": []
        },
        {
          "id": "wall-2",
          "thickness": 0.12,
          "openings": []
        },
        {
          "id": "wall-3",
          "thickness": 0.12,
          "openings": [
            {
              "id": "door-1",
              "kind": "door",
              "from": 0.62,
              "to": 0.965,
              "sill": 0,
              "head": 2.1
            }
          ]
        },
        {
          "id": "wall-4",
          "thickness": 0.12,
          "openings": []
        },
        {
          "id": "wall-5",
          "thickness": 0.12,
          "openings": []
        }
      ],
      "obstacles": [
        {
          "id": "column-a",
          "kind": "column",
          "polygon": [
            [
              -1.95,
              -1.65
            ],
            [
              -1.5,
              -1.65
            ],
            [
              -1.5,
              -1.25
            ],
            [
              -1.95,
              -1.25
            ]
          ]
        },
        {
          "id": "column-b",
          "kind": "column",
          "polygon": [
            [
              1.88,
              -0.42
            ],
            [
              2.27,
              -0.42
            ],
            [
              2.27,
              0.07
            ],
            [
              1.88,
              0.07
            ]
          ]
        },
        {
          "id": "swing-a",
          "kind": "door-swing",
          "openingId": "door-1",
          "polygon": [
            [
              2.5,
              1.909
            ],
            [
              2.5,
              1.012
            ],
            [
              2.3829180055786137,
              1.019673959347692
            ],
            [
              2.267839316543039,
              1.0425645338187057
            ],
            [
              2.1567329611685144,
              1.0802800593373758
            ],
            [
              2.0515,
              1.1321752128053584
            ],
            [
              1.9539409981791775,
              1.197362053758762
            ],
            [
              1.8657252172756669,
              1.274725217275667
            ],
            [
              1.7883620537587621,
              1.3629409981791776
            ],
            [
              1.7231752128053586,
              1.4605
            ],
            [
              1.6712800593373758,
              1.5657329611685145
            ],
            [
              1.6335645338187057,
              1.6768393165430389
            ],
            [
              1.6106739593476922,
              1.7919180055786137
            ],
            [
              1.603,
              1.909
            ]
          ]
        }
      ]
    },
    "path": "rooms/l-living-v1.glb",
    "checksum": "411bec1e516622ffc8a0dd85edcd9b429b40149056e3f71c6fb7a98189ebd091"
  }
};
