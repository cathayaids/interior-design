// Geometry replay of the project's hand-drawn house-A, based on the annotated room dimensions and wall/opening positions.
const point = (x, z) => ({x:(60 + x * 100) / 1.12, z:(60 + z * 100) / 1.12});
const room = (name, length_m, width_m) => ({ name, length_m, width_m, size_source:'labeled' });
const area = (room_number, x0, z0, x1, z1) => ({
  room_number, polygon:[point(x0, z0), point(x1, z0), point(x1, z1), point(x0, z1)],
});
const wall = (x0, z0, x1, z1) => ({a:point(x0, z0), b:point(x1, z1)});
const opening = (kind, wall_number, start, end, wallLength) => ({
  kind, wall_number, start:start / wallLength, end:end / wallLength,
});

export const houseAAnalysis = {
  is_floor_plan:true,
  rooms:[room('客廳', 4, 3), room('書房', 3, 3), room('廚房', 3, 3)],
  geometry:{
    canvas:{width:1000, height:530 / 1.12},
    scale:{kind:'dimension', a:point(0, 0), b:point(4, 0), label:'4.0', unit:'m'},
    rooms:[area(1, 0, 0, 4, 3), area(2, 4, 0, 7, 3), area(3, 7, 0, 10, 3), area(null, 0, 3, 10, 4)],
    walls:[
      wall(0, 0, 4, 0), wall(0, 3, 4, 3),
      wall(4, 0, 7, 0), wall(4, 3, 7, 3),
      wall(7, 0, 10, 0), wall(7, 3, 10, 3),
      wall(0, 0, 0, 3), wall(4, 0, 4, 3), wall(7, 0, 7, 3), wall(10, 0, 10, 3),
      wall(0, 3, 0, 4), wall(10, 3, 10, 4), wall(0, 4, 10, 4),
    ],
    openings:[
      opening('window', 1, 1, 2.3, 4), opening('door', 2, 0.42, 1.32, 4),
      opening('door', 4, 0.62, 1.52, 3), opening('door', 6, 0.77, 1.67, 3),
    ],
  },
};
