// Coordenadas locales de la silueta. Origen entre los hombros en X, pies en Y = 800.
// Los dos eslabones de cada brazo giran sobre hombro y codo, sin deformar la tela.
window.drawMascot = function (ctx, brand, x, floor, height, time, pose, previous = pose, blend = 1) {
  const green = '#8bfb1b';
  const rim = '#527343';
  const seam = '#263129';
  const radians = Math.PI / 180;

  function shape(path, fill = '#000', stroke, width = 2) {
    const outline = new Path2D(path);
    ctx.fillStyle = fill;
    ctx.fill(outline);
    if (stroke) {
      ctx.lineWidth = width;
      ctx.strokeStyle = stroke;
      ctx.stroke(outline);
    }
  }

  function leg(side) {
    ctx.save();
    ctx.scale(side, 1);
    // Muslo, rodilla, pantorrilla y media con dos franjas.
    shape('M16 427 L85 415 Q96 453 91 489 L95 529 Q97 545 93 558 Q107 601 99 635 L92 730 L64 738 Q64 679 52 635 Q45 607 51 568 Q44 556 45 526 Z', '#000', rim);
    shape('M49 567 Q72 572 96 563 L99 575 Q79 584 49 578 Z M49 585 Q78 591 100 581 L101 585 Q77 596 49 590 Z', green);
    shape('M95 610 L87 713 L84 716 Z', seam);
    // Talón, empeine, puntera, suela y tacos.
    shape('M62 726 Q79 733 93 722 L108 747 Q118 754 139 759 Q153 763 150 779 Q130 790 56 780 Q52 765 62 726Z', '#000', rim);
    shape('M56 777 Q117 785 150 774 L150 781 L137 786 L135 793 H125 L123 787 H104 L102 794 H93 L91 787 L74 785 L72 792 H61 L60 784 L55 782 Z', green);
    shape('M68 753 L102 758 L128 766 L91 764 Z M83 743 L98 738 L100 741 L86 746 Z M89 749 L104 744 L106 747 L92 752 Z', green);
    ctx.restore();
  }

  const swing = Math.sin(time * 6.8);
  const breath = Math.sin(time * 2.7);
  // Ángulos absolutos respecto a la vertical que apunta al suelo.
  const angles = {
    idle: [13 + breath, 2],
    wave: [54 + 3 * swing, 169 + 13 * swing],
    point: [75 + breath, 108 + breath],
    thumbs: [31, 139 + 2 * breath],
  };

  function hand(name) {
    if (name === 'wave') {
      shape('M-11 -5 L-19 13 L-32 26 Q-34 34 -26 32 L-17 26 L-15 55 Q-11 62 -7 56 L-6 32 L-4 64 Q1 71 4 63 L4 33 L9 59 Q14 63 16 55 L12 29 L21 47 Q27 51 28 44 L20 15 L11 -5Z', '#000', rim);
    } else if (name === 'point') {
      shape('M-11 -5 Q-26 12 -19 29 L-13 38 L5 39 L7 65 Q12 73 16 65 L17 23 L11 -5Z', '#000', rim);
    } else if (name === 'thumbs') {
      ctx.rotate(46 * radians);
      shape('M-12 -6 L-22 14 Q-26 21 -21 34 L-15 46 Q-7 50 13 46 Q22 45 18 33 L15 25 L42 25 Q51 19 42 13 L24 10 L9 -5Z', '#000', rim);
    } else {
      shape('M-11 -5 L-15 15 L-11 42 Q-7 50 7 47 L15 37 L17 16 L10 -5Z', '#000', rim);
    }
  }

  function arm(side) {
    const [upper, lower] = side < 0 ? [22, -32] :
      angles[pose].map((angle, i) => angles[previous][i] * (1 - blend) + angle * blend);
    ctx.save();
    ctx.scale(side, 1);
    ctx.translate(83, 171);
    ctx.rotate(-upper * radians);
    shape('M-21 42 Q-22 96 -15 133 Q0 150 16 133 Q27 95 24 43Z', '#000', rim);
    // Manga, ribete y marca oficial en el brazo en reposo.
    shape('M-29 -16 Q3 -44 25 -13 Q34 3 32 38 L34 66 Q8 74 -30 66 L-33 21Z', '#000', rim);
    shape('M-30 58 Q4 66 34 58 L34 65 Q2 73 -30 65Z', green);
    if (side < 0) {
      ctx.save();
      ctx.scale(-1, 1);
      ctx.drawImage(brand.word, -28, 30, 44, 44 * 366 / 2448);
      ctx.restore();
    }
    ctx.translate(0, 128);
    ctx.rotate((upper - lower) * radians);
    shape('M-16 -5 Q-24 22 -19 49 L-11 110 L11 110 Q14 83 22 43 Q25 17 15 -6 Q2 -18 -16 -5Z', '#000', rim);
    shape('M-13 92 H14 L12 101 H-12Z', green);
    ctx.translate(0, 108);
    if (side < 0) hand('idle');
    else {
      // Las manos se relevan mientras el brazo cambia de posición.
      if (blend < 1 && previous !== pose) {
        ctx.save();
        ctx.globalAlpha *= 1 - blend;
        hand(previous);
        ctx.restore();
        ctx.globalAlpha *= blend;
      }
      hand(pose);
    }
    ctx.restore();
  }

  ctx.save();
  ctx.translate(x, floor - height);
  ctx.scale(height / 800, height / 800);
  ctx.lineJoin = 'round';
  leg(-1);
  leg(1);
  shape('M-69 341 H69 Q87 398 98 476 L26 490 L1 424 L-21 491 L-97 482 Q-88 395 -69 341Z', '#000', rim);
  shape('M-76 376 L-84 461 L-95 477Z M75 369 L94 464 L85 458Z M-95 474 L-23 483 L-22 490 L-96 481Z M25 483 L97 469 L97 475 L26 489Z', green);
  shape('M-56 371 L-29 405 L-48 392Z M3 419 L37 388 L10 405 L49 448Z', seam);

  // La respiración nace en la cintura, con los pies anclados al suelo.
  ctx.translate(0, 348);
  ctx.scale(1 + 0.006 * breath, 1 + 0.012 * breath);
  ctx.translate(0, -348);
  arm(-1);
  arm(1);
  shape('M-24 93 L-28 128 L-69 148 L0 215 L68 147 L28 128 L23 92Z', '#000', rim);
  shape('M-31 126 Q-14 151 0 154 Q19 148 31 126 L87 146 Q63 184 80 226 L63 301 L70 352 Q12 365 -71 352 L-62 303 L-80 226 Q-68 182 -87 146Z', '#000', rim);
  shape('M-33 127 Q-18 147 0 152 Q19 144 33 127 L38 131 Q24 155 0 163 Q-23 154 -38 131Z M-42 132 L-92 149 L-96 156 L-47 141Z M42 132 L92 149 L96 156 L47 141Z', green);
  shape('M-78 226 L-54 291 L-64 280Z M78 226 L55 294 L65 280Z', green);
  shape('M-64 316 L4 333 L-42 327 L-68 341Z M63 299 L39 314 L65 308Z M-69 218 L-18 233 L-52 228Z M66 221 L23 235 L58 229Z', seam);
  ctx.drawImage(brand.star, 20, 184, 36, 36 * 918 / 1044);

  ctx.translate(0, 110);
  ctx.rotate((2 * breath + 4 * ((pose === 'wave' ? blend : 0) + (previous === 'wave' ? 1 - blend : 0))) * radians);
  shape('M-39 -48 Q-46 -96 -7 -100 Q33 -105 40 -73 L38 -37 Q34 -9 13 5 Q1 11 -15 4 Q-36 -11 -39 -48Z', '#000', rim, 2.5);
  ctx.restore();
};
