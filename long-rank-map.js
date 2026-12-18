export const LONG_RANK_MAP_TITLE = 'Wheel of fortune · 긴 코스 (3배)';

export function createLongRankMap(base) {
  const extension = base.goalY * 2;
  const wallBends = [
    [[2, 80], [2, 94], [9.75, 105], [9.75, 108], [8.25, 110], [8.25, 122], [11.5, 130], [11.5, 140], [8.25, 148], [8.25, 175], [2, 190], [2, 204], [9.75, 215], [9.75, 218], [8.25, 220], [8.25, 232], [11.5, 240], [11.5, 250], [8.25, 258], [8.25, 276], [4, 285], [4, 293], [8.25, 302]],
    [[24, 75], [20, 85], [20, 95], [24, 105], [24, 120], [17.5, 135], [17.5, 149], [24, 160], [24, 165], [24, 177], [20, 185], [20, 195], [24, 203], [24, 230], [17.5, 245], [17.5, 259], [24, 270], [24, 275], [24, 287], [20, 295], [20, 305], [24, 313]],
  ];
  const walls = base.entities.slice(0, 2).map((entity, side) => ({
    ...entity,
    shape: {
      ...entity.shape,
      points: entity.shape.points.flatMap(([x, y]) => y === 65
        ? [[x, y], ...wallBends[side]]
        : [[side && y >= 106.75 ? 17 : x, y >= 99 ? y + extension : y]]),
    },
  }));
  const obstacles = base.entities.slice(2).filter(entity => entity.position.y < 99);
  const finishObstacles = base.entities.slice(2).filter(entity => entity.position.y >= 99)
    .map(entity => ({...entity, position: {...entity.position, y: entity.position.y + extension}}));
  // The original peg grid leaves marble-sized pockets against the extended wall bends.
  const extraObstacles = [0, 111].flatMap(offset =>
    obstacles.filter(entity => entity.position.y >= 65 && entity.type === 'kinematic'
      && entity.position.x < (offset ? 20 : 24)).map(entity => ({
      ...entity,
      position: {...entity.position, y: entity.position.y + offset},
    })));
  const bumperRows = [
    [82, [5, 16, 18]], [103, [12, 16, 20]], [115, [10, 16, 20]],
    [125, [11.5, 16, 18]], [146, [11, 13, 16]], [152, [10, 13, 16]],
    [162, [10, 14, 16]], [174, [10, 13, 17]], [180, [12.5, 17, 18.5]],
    [185, [7, 10, 14]], [199, [8, 12, 16]], [205, [5, 9, 21]],
    [212, [12, 16, 20]], [230, [10, 14, 18]], [235, [11.5, 16, 18]],
    [263, [11, 15, 19]], [267, [10, 14, 18]],
    [274, [12, 15, 22]], [279, [9, 11, 17]], [290, [12.5, 17, 18.5]],
    [303, [10, 13, 16]],
  ];
  const bumpers = bumperRows.flatMap(([y, xs]) => xs.map((x, column) => ({
    type: 'static', position: {x, y: y + column * 3},
    shape: {type: 'circle', radius: 0.45, color: '#b7c7de'},
    props: {density: 1, angularVelocity: 0, restitution: 0.85},
  })));
  const ramps = [112, 167, 222, 277].map((y, row) => ({
    type: 'static', position: {x: 0, y: 0},
    shape: {type: 'polyline', color: '#69717e', points: row % 2
      ? [[24, y], [13.5, y + 5]]
      : [[8.25, y], [18.75, y + 5]]},
    props: {density: 1, angularVelocity: 0, restitution: 0.2},
  }));
  const wheels = [[11, 85, 2.5], [14.5, 135, 1.7], [11, 195, 2.5], [14.5, 245, 1.7]]
    .flatMap(([x, y, width], index) => {
      const color = index % 2 ? '#f3b86c' : '#66d9d0';
      const props = {density: 1, angularVelocity: index % 2 ? -1.8 : 1.4, restitution: 0.3};
      return [
        ...[0, Math.PI / 3, Math.PI * 2 / 3].map(rotation => ({
          type: 'kinematic', position: {x, y}, props,
          shape: {type: 'box', width, height: 0.14, rotation, color},
        })),
        {type: 'kinematic', position: {x, y}, props,
          shape: {type: 'circle', radius: 0.35, color}},
      ];
    });
  const splitters = [141, 251].map(y => ({
    type: 'static', position: {x: 14.5, y},
    shape: {type: 'polyline', color: '#f3b86c', points: [[-2, 2], [0, 0], [2, 2]]},
    props: {density: 1, angularVelocity: 0, restitution: 0.2},
  }));
  const extraRotors = [
    [15, 96, 2.4], [13.5, 109, 2.4], [15, 122, 2.4], [17.5, 155, 2.1], [13.5, 161, 2.3],
    [13.5, 208, 2.4], [13.5, 218, 2.4], [14, 258, 2.4], [15, 298, 2.4], [15, 315, 2.4],
  ].map(([x, y, width], index) => ({
    type: 'kinematic', position: {x, y},
    shape: {type: 'box', width, height: 0.12, rotation: 0, color: '#a4bfff'},
    props: {density: 1, angularVelocity: index % 2 ? -2.2 : 1.8, restitution: 0.3},
  }));
  return {
    ...base,
    title: LONG_RANK_MAP_TITLE,
    goalY: base.goalY + extension,
    zoomY: base.zoomY + extension,
    adBoards: base.adBoards.map(board => ({...board, y: board.y + extension})),
    entities: [...walls, ...base.entities.slice(2).filter(entity => entity.position.y < 65), ...extraObstacles, ...ramps, ...wheels, ...splitters, ...extraRotors, ...bumpers, ...finishObstacles],
  };
}
