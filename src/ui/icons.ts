/** Icon path data (24×24, stroked). */
export const ICONS = {
  select: ['M6 3l13 8-6 1.5L10 19z'],
  rect: ['M5 6h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z'],
  ellipse: ['M3 12a9 7 0 1 0 18 0a9 7 0 1 0-18 0'],
  person: ['M8.5 7a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0-7 0', 'M5 21c0-4 3-7 7-7s7 3 7 7'],
  document: ['M6 3h9l4 4v14H6z', 'M15 3v4h4'],
  cylinder: ['M5 6a7 2.5 0 1 0 14 0a7 2.5 0 1 0-14 0', 'M5 6v12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V6'],
  text: ['M5 6h14', 'M12 6v13'],
  arrow: ['M5 19L19 5', 'M10 5h9v9'],
  alignLeft: ['M4 3v18', 'M8 7h11', 'M8 15h7'],
  alignCenter: ['M12 3v18', 'M6 7h12', 'M8 15h8'],
  alignRight: ['M20 3v18', 'M5 7h11', 'M9 15h7'],
  alignTop: ['M3 4h18', 'M7 8v11', 'M15 8v7'],
  alignMiddle: ['M3 12h18', 'M7 6v12', 'M15 8v8'],
  alignBottom: ['M3 20h18', 'M7 5v11', 'M15 9v7'],
  distH: ['M4 4v16', 'M20 4v16', 'M10 8v8', 'M14 8v8'],
  distV: ['M4 4h16', 'M4 20h16', 'M8 10h8', 'M8 14h8'],
  forward: ['M12 4l8 4-8 4-8-4z', 'M4 13l8 4 8-4'],
  backward: ['M4 11l8 4 8-4', 'M12 4l8 4-8 4-8-4z'],
  elbow: ['M4 6h8v12h8'],
  straight: ['M4 18L20 6'],
  loop: ['M20 5H6v14h14'],
  sun: ['M8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0', 'M12 2v2', 'M12 20v2', 'M2 12h2', 'M20 12h2', 'M4.9 4.9l1.4 1.4', 'M17.7 17.7l1.4 1.4', 'M4.9 19.1l1.4-1.4', 'M17.7 6.3l1.4-1.4'],
  moon: ['M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z'],
  dash: ['M3 12h4', 'M10 12h4', 'M17 12h4'],
} as const;

export type IconName = keyof typeof ICONS;
