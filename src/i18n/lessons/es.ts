import type { LessonTranslationMap } from './index';

export const esLessons: LessonTranslationMap = {
  'back-rank-mate': {
    title: 'Mate del pasillo',
    subtitle: 'Aprovecha al rey atrapado tras su propio muro de peones',
    badge: 'Patrón de mate',
    goalLabel: 'Objetivo: Ganar y defender',
    summary:
      'Castiga a un rey atrapado en la última fila, desvía a las torres defensoras, crea casillas de escape y ejecuta mates imparables por el pasillo.',
    levels: {
      theory: {
        title: 'El rey atrapado',
        subtitle: 'Guía paso a paso sobre la debilidad de la última fila y el sacrificio de dama',
        introText:
          'Cuando un rey enrocado queda encerrado por sus propios peones (f7, g7, h7) sin casilla de escape (aire), cualquier jaque en la 8.ª fila es mortal. Si solo una pieza defiende esa fila, un sacrificio la sobrecarga o elimina.',
        antiExample: {
          label: 'Por qué dudar permite abrir una casilla de escape',
          explanation:
            'Vacilar con 1. h3 da tiempo a las negras para jugar 1...h6, creando aire para su rey y neutralizando por completo el mate del pasillo.',
        },
        checkpoint: {
          question:
            'Juegan blancas (Qe4, Re1 vs Rd8, Qa5). ¿Por qué es vulnerable el rey negro en la última fila?',
          options: [
            {
              label: 'Los peones en f7, g7 y h7 bloquean todas las casillas de escape (sin aire)',
              feedback:
                '¡Correcto! El rey no tiene adónde huir, así que un jaque de torre en e8 decide la partida.',
            },
            {
              label: 'La dama negra en a5 está indefensa',
              feedback:
                'La dama está sin defensa, pero la táctica ganadora inmediata es un mate forzado en la 8.ª fila.',
            },
          ],
        },
        steps: [
          {
            prompt: 'Paso 1: Sacrifica la dama en e8 para eliminar la defensa de la torre.',
            wrongHint: 'Juega 1. Qe8+ directamente para forzar la captura.',
            mistakeDemos: {
              h2h3: '1. h3? da tiempo a las negras para abrir aire con 1...h6 y escapar del mate.',
            },
          },
          {
            prompt: 'Paso 2: Recaptura en e8 con tu torre para dar mate del pasillo.',
            wrongHint: 'Juega Rxe8# con jaque mate.',
          },
        ],
      },
      'drill-1': {
        title: 'Batería en columna abierta',
        subtitle: 'Rompe la última fila negra aprovechando la defensa sobrecargada',
        objectiveText: 'Explota la debilidad de la última fila y da jaque mate.',
        failureHint:
          'Juega 1. Qxb8+! Qe8 2. Qxe8# para mate en 2 (1. Rd8+ también gana, forzando mate en 3).',
        successText: '¡Remate limpio! Dama y torre superaron a la única defensora.',
      },
      'drill-2': {
        title: 'Desviación de la guardia',
        subtitle: 'Elimina a la defensora blanca de la 1.ª fila sacrificando la dama',
        objectiveText: 'Sacrifica la dama en d1 para forzar el jaque mate.',
        failureHint: 'Juega 1...Qxd1+! Tras 2. Qe1 Qxe1# las blancas no tienen escape.',
        successText: '¡Brillante desviación! Eliminar la torre de d1 dejó a las blancas indefensas.',
      },
      'drill-3': {
        title: 'Jaque perpetuo bajo amenaza',
        subtitle: 'Las negras amenazan mate en la 1.ª fila: fuerza tablas con jaque perpetuo',
        objectiveText: 'Mantén las tablas dando jaques continuos entre f7 y f8.',
        failureHint:
          'Las jugadas pasivas permiten mate en la 1.ª fila. Da jaque perpetuo: 1. Qxf7+ Kh8 2. Qf8+ Kh7 3. Qf7+.',
        successText: '¡Defensa increíble! El jaque perpetuo salvó la partida bajo amenaza de mate.',
      },
      'drill-4': {
        title: 'Pasillo de dos torres',
        subtitle: 'Invade la 8.ª fila cuando el rival no tiene casilla de escape',
        objectiveText: 'Rompe en la última fila y da mate en 2 jugadas.',
        failureHint: 'Juega 1. Rb8+! Tras 1...Rxb8 2. Rxb8# el pasillo resulta fatal.',
        successText: '¡Ruptura demoledora! Las torres dobladas decidieron la partida.',
      },
      'drill-5': {
        title: 'Eliminación doble de torres',
        subtitle: 'Supera a dos defensoras con un cambio en d8 seguido de Qe8+',
        objectiveText: 'Ejecuta la combinación forzada de 3 jugadas para dar mate del pasillo.',
        failureHint: 'Juega 1. Rxd8+! Rxd8 2. Qe8+! Rxe8 3. Rxe8#.',
        successText: '¡Cálculo magistral! Desmantelaste a ambas defensoras y diste mate.',
      },
    },
  },

  'greek-gift': {
    title: 'El Regalo Griego',
    subtitle: 'El clásico sacrificio de alfil en h7 (o h2)',
    badge: 'Sacrificio táctico',
    goalLabel: 'Objetivo: Ganar',
    summary:
      'Destruye el escudo de peones del rey enrocado con el sacrificio Bxh7+, lleva el caballo a g5 y la dama a h5, y remata al rey o refuta sacrificios defectuosos.',
    levels: {
      theory: {
        title: 'El sacrificio clásico',
        subtitle: 'Guía paso a paso del sacrificio Bxh7+ y la continuación con dama',
        introText:
          'El sacrificio del Regalo Griego (Bxh7+) funciona cuando f6 está controlado (aquí por el peón blanco en e5), impidiendo la defensa del caballo. Tras 1. Bxh7+ Kxh7 2. Ng5+ Kg8 3. Qh5, las blancas crean amenazas imparables sobre h7 y f7.',
        antiExample: {
          label: 'Por qué un defensor en f6 lo refuta',
          explanation:
            'Si las negras tienen un caballo en f6 o pueden cambiar en g5, el sacrificio falla y las blancas quedan con pieza de menos sin ataque.',
        },
        checkpoint: {
          question: '¿Cuál es el requisito más importante antes de jugar Bxh7+?',
          options: [
            {
              label: 'La casilla f6 debe estar neutralizada para que ningún caballo defienda h7',
              feedback:
                '¡Exacto! El peón en e5 aleja al defensor, permitiendo Ng5+ y Qh5 sin obstáculos.',
            },
            {
              label: 'Las blancas deben enrocar largo primero',
              feedback:
                'La posición del propio rey es secundaria; lo esencial es la debilidad en h7 y la batería Ng5/Qh5.',
            },
          ],
        },
        steps: [
          {
            prompt: 'Paso 1: Sacrifica el alfil en h7 para abrir el refugio del rey negro.',
            wrongHint: 'Juega 1. Bxh7+ para atraer al rey negro a la casilla abierta.',
          },
          {
            prompt: 'Paso 2: Salta a g5 con jaque; no hay defensor en f6 que pueda capturarte.',
            wrongHint: 'Juega 2. Ng5+ para obligar al rey a retroceder.',
          },
          {
            prompt: 'Paso 3: Incorpora la dama al ataque en h5, amenazando mate inmediato en h7.',
            wrongHint: 'Juega 3. Qh5 amenazando 4. Qh7# y 4. Qxf7+.',
          },
          {
            prompt: 'Paso 4: Las negras defienden h7 con ...Nf8. Captura en f7 con jaque.',
            wrongHint: 'Juega 4. Qxf7+ forzando al rey negro hacia el rincón.',
          },
          {
            prompt: 'Paso 5: Sube tu torre por la 3.ª fila para preparar un mate decisivo en la columna h.',
            wrongHint: 'Juega 5. Re3 para sumar la torre al ataque vía h3.',
          },
        ],
      },
      'drill-1': {
        title: 'Regalo Griego clásico',
        subtitle: 'Lanza Bxh7+, sigue con Ng5+ y Qh5, y aplasta al rey negro',
        objectiveText: 'Ejecuta el sacrificio en h7 y convierte el ataque ganador.',
        failureHint:
          'Juega 1. Bxh7+! Si 1...Kxh7 2. Ng5+ Kg8 3. Qh5 gana; si 1...Kh8 2. Ng5 da un ataque decisivo.',
        successText: '¡Regalo Griego de manual! Destruir el escudo de h7 dejó sin defensa a las negras.',
      },
      'drill-2': {
        title: 'Cacería del rey en el flanco',
        subtitle: 'Las negras fueron a h7 tras el sacrificio: da jaque doble y mate en 2',
        objectiveText: 'Desata el jaque doble y fuerza el jaque mate en 2 jugadas.',
        failureHint:
          'Juega 1. Nxf8+! (jaque doble; Bc1 cubre h6). Tras 1...Kg8 o 1...Kh8, remata con 2. Qh7#.',
        successText: '¡Cacería letal! El jaque doble no dejó defensa contra Qh7#.',
      },
      'drill-3': {
        title: 'Refutar un Regalo Griego defectuoso',
        subtitle: 'Las blancas sacrificaron sin base en h7: elimina el caballo y gana con negras',
        objectiveText: 'Captura el caballo atacante e impón tu pieza de ventaja.',
        failureHint:
          'Juega 1...Bxg5!, eliminando la única pieza atacante blanca y quedando con pieza limpia de más.',
        successText: '¡Defensa de manual! Tomar el caballo en g5 desarmó el ataque blanco.',
      },
      'drill-4': {
        title: 'Eliminar al defensor de f6',
        subtitle: 'Explota la clavada en f6 con 1. exf6 para ganar una pieza entera',
        objectiveText: 'Captura en f6 con 1. exf6 e impón tu ventaja material.',
        failureHint:
          '¡El caballo negro en f6 está clavado contra su dama! Juega 1. exf6! para ganar material.',
        successText: '¡Gran preparación! Aprovechar la clavada abrió el camino a la victoria.',
      },
    },
  },

  'knight-mating-nets': {
    title: 'Redes de mate con caballo',
    subtitle: 'Mate de la coz, mate árabe y mate de Anastasia',
    badge: 'Patrón de mate',
    goalLabel: 'Objetivo: Ganar',
    summary:
      'Domina los patrones icónicos donde manda el caballo: el mate de la coz de Philidor, el mate árabe de torre y caballo, y el mate de Anastasia por el borde.',
    levels: {
      theory: {
        title: 'El legado de Philidor',
        subtitle: 'Guía paso a paso del clásico mate de la coz',
        introText:
          'El mate de la coz de Philidor es pura geometría: el caballo da jaque en f7, salta a h6 con jaque doble, la dama se sacrifica en g8 obligando a la torre a bloquear la casilla de escape del rey, y el caballo vuelve a f7 dando mate.',
        antiExample: {
          label: 'Por qué falla 1. Qh4?',
          explanation:
            '1. Qh4? permite 1...h6, expulsando al caballo y rompiendo la coordinación necesaria para la combinación.',
        },
        checkpoint: {
          question: 'Tras 1. Nf7+ Kg8, ¿por qué 2. Nh6+! es totalmente imparable?',
          options: [
            {
              label: 'Es un jaque doble de dama y caballo que obliga a mover al rey',
              feedback:
                '¡Exacto! En un jaque doble no se puede capturar el caballo ni interponer una pieza: el rey debe ir a h8.',
            },
            {
              label: 'El caballo en h6 está defendido por un peón',
              feedback:
                'No hay peón defendiendo h6. Funciona porque el rey está atacado por dos piezas a la vez.',
            },
          ],
        },
        steps: [
          {
            prompt: 'Paso 1: Da jaque en f7 con el caballo para empujar al rey hacia la esquina.',
            wrongHint: 'Juega 1. Nf7+ para iniciar la secuencia del mate de la coz.',
            mistakeDemos: {
              c4h4: '1. Qh4 permite 1...h6, expulsando al caballo y salvando a las negras.',
            },
          },
          {
            prompt: 'Paso 2: Da jaque doble con caballo y dama. El rey debe retirarse a h8.',
            wrongHint: 'Salta a h6 dando jaque con caballo y dama a la vez.',
          },
          {
            prompt: 'Paso 3: ¡Sacrifica la dama en g8! El caballo en h6 cubre la casilla, forzando la captura de torre.',
            wrongHint: 'Juega Qg8+: las negras deben recapturar con la torre.',
          },
          {
            prompt: 'Paso 4: El rey negro está asfixiado por sus propias piezas. ¡Da mate en f7!',
            wrongHint: 'Juega Nf7# para completar el mate de la coz.',
          },
        ],
      },
      'drill-1': {
        title: 'La esquina árabe',
        subtitle: 'El caballo en f6 cubre g8 y protege a la torre en h7',
        objectiveText: 'Da mate árabe en 1 jugada.',
        failureHint: 'Juega 1. Rh7#: el caballo en f6 protege la torre y controla g8.',
        successText: '¡Mate árabe de manual! Caballo y torre forman una trampa inexpugnable.',
      },
      'drill-2': {
        title: 'Mate de Anastasia en el borde',
        subtitle: 'Sacrifica la dama en h7 y encierra al rey con Ne7 y Rh3#',
        objectiveText: 'Sacrifica la dama en h7 y da mate con la torre.',
        failureHint: 'Juega 1. Qxh7+! Kxh7 2. Rh3#: el caballo en e7 corta g8 y g6.',
        successText: '¡Pura belleza! Mate de Anastasia ejecutado con precisión quirúrgica.',
      },
      'drill-3': {
        title: 'Ejecución de la coz',
        subtitle: 'Ejecuta la combinación completa de 3 jugadas empezando por el jaque doble',
        objectiveText: 'Empieza con el jaque doble y da mate de la coz en 3 jugadas.',
        failureHint: 'Juega 1. Nh6+! Kh8 2. Qg8+! Rxg8 3. Nf7#.',
        successText: '¡Patrón inmortal! Mate de la coz de Philidor sin fallos.',
      },
      'drill-4': {
        title: 'Mate árabe con negras',
        subtitle: 'Encuentra el mate de torre y caballo en la esquina desde el bando negro',
        objectiveText: 'Da mate árabe con negras en 1 jugada.',
        failureHint: 'Juega 1...Rh2#: el caballo en f3 cubre g1 y protege h2.',
        successText: '¡Buen ojo! El mate árabe funciona igual desde ambos lados del tablero.',
      },
      'drill-5': {
        title: 'Golpe de desviación en f7',
        subtitle: 'Sacrifica en f7 con dama y caballo para forzar mate en 3',
        objectiveText: 'Encuentra el sacrificio ganador en f7 y da mate en 3 jugadas.',
        failureHint:
          'Juega 1. Qxf7+! Tras 1...Rxf7 2. Re8+ Rf8 3. Rxf8# el caballo en g5 sella el triunfo.',
        successText: '¡Cálculo fenomenal! El sacrificio en f7 quebró toda resistencia.',
      },
    },
  },

  'opposite-side-castling': {
    title: 'Enroques opuestos',
    subtitle: 'Tormentas de peones, apertura de columnas y carreras de ataque',
    badge: 'Estrategia de ataque',
    goalLabel: 'Objetivo: Ganar',
    summary:
      'Domina la carrera cuando los reyes enrocan en flancos opuestos: abre la columna h con puntos de ruptura, sacrifica la calidad para destruir el enroque y golpea con fuerza.',
    levels: {
      theory: {
        title: 'El punto de ruptura',
        subtitle: 'Guía paso a paso para abrir la columna h con h4–h5',
        introText:
          'Con enroques opuestos, los detalles posicionales pasan a segundo plano: gana quien abre columnas contra el rey rival primero. El peón negro en g6 sirve de «gancho»: las blancas avanzan h4–h5 para forzar la apertura de la columna h.',
        antiExample: {
          label: 'Por qué el juego lento en el centro pierde la carrera',
          explanation:
            'Perder tiempo con jugadas pasivas como a3 da a las negras total libertad para atacar el flanco de dama y llegar antes.',
        },
        checkpoint: {
          question: '¿Por qué el peón negro en g6 es un objetivo para el ataque blanco?',
          options: [
            {
              label: 'Crea un punto de contacto que permite abrir la columna h con h4–h5',
              feedback:
                '¡Exacto! El peón en g6 garantiza el choque cuando las blancas empujan h5, abriendo la columna h.',
            },
            {
              label: 'Deja retrasado al peón de f7',
              feedback:
                'En enroques opuestos, abrir líneas hacia el rey importa mucho más que las debilidades estructurales.',
            },
          ],
        },
        steps: [
          {
            prompt: 'Paso 1: Lanza el peón h hacia adelante para iniciar la tormenta sobre g6.',
            wrongHint: 'Juega 1. h4 para empezar a abrir el flanco de rey.',
          },
          {
            prompt: 'Paso 2: Avanza el peón a h5 para hacer contacto con el peón de g6.',
            wrongHint: 'Juega 2. h5 para forzar la apertura de la columna.',
          },
          {
            prompt: 'Paso 3: Ofrece el cambio de alfiles de casillas negras en h6 para eliminar al principal defensor.',
            wrongHint: 'Juega 3. Bh6 para cambiar el alfil fianchetado del rey negro.',
          },
          {
            prompt: 'Paso 4: Recaptura en h6 con la dama, formando una batería letal en la columna h.',
            wrongHint: 'Juega 4. Qxh6 con amenazas decisivas por la columna h.',
          },
        ],
      },
      'drill-1': {
        title: 'La columna h abierta',
        subtitle: 'La columna h está abierta: invade con la dama para forzar mate en 3',
        objectiveText: 'Invade la columna h con tu dama y fuerza mate en 3.',
        failureHint: 'Juega 1. Qh6! Si 1...fxg6, 2. Qxg6+ Kh8 3. Qxh7#. Las negras no tienen defensa contra el mate.',
        successText: '¡Invasión aplastante! Qh6 dejó sin recursos defensivos a las negras.',
      },
      'drill-2': {
        title: 'Sacrificio de calidad siciliano',
        subtitle: 'Destroza el escudo de peones blanco con el clásico golpe ...Rxc3',
        objectiveText: 'Sacrifica la torre en c3 y fuerza el mate con la dama.',
        failureHint:
          'Juega 1...Rxc3! Tras 2. bxc3 Qxc3, el alfil de g7 apoya un mate imparable en b2 o a1.',
        successText: '¡Espectacular sacrificio ...Rxc3! El escudo destrozado sentenció la partida.',
      },
      'drill-3': {
        title: 'Batería coordinada en h',
        subtitle: 'Dama y torre por la columna h dan mate en la última fila',
        objectiveText: 'Da jaque mate en 2 jugadas aprovechando la columna h abierta.',
        failureHint: 'Juega 1. Qh7+! Kf8 2. Qh8#: el alfil en g5 quita la casilla de escape e7.',
        successText: '¡Ejecución impecable! Qh7+ y Qh8# no dejaron salida al rey.',
      },
      'drill-4': {
        title: 'El remate yugoslavo',
        subtitle: 'Elimina al alfil del dragón en g7 y da mate con la dama',
        objectiveText: 'Ejecuta la combinación forzada de 3 jugadas para dar mate al rey negro.',
        failureHint:
          'Juega 1. Bxg7! Kxg7 2. Qh6+! Kg8 (o Kh8) 3. Qxh7# con el apoyo de la torre de h1.',
        successText: '¡Ataque magistral! Eliminar el alfil de g7 abrió las puertas al mate.',
      },
    },
  },

  'distant-opposition-and-triangulation': {
    title: 'Oposición distante y triangulación',
    subtitle: 'Controla casillas clave a distancia y pasa el turno con el triángulo del rey',
    badge: 'Final de peones',
    goalLabel: 'Objetivo: Ganar y defender',
    summary:
      'Domina la oposición distante (mantener un número impar de casillas entre los reyes) y la triangulación para perder un tiempo y poner al rival en zugzwang cuando no quedan jugadas de peón.',
    levels: {
      theory: {
        title: 'El triángulo del rey',
        subtitle: 'Guía paso a paso para perder un tiempo con la triangulación',
        introText:
          'Cuando ambos reyes se enfrentan y no quedan tiempos de peón, puedes ceder el turno recorriendo un triángulo de 3 jugadas (Ke5 → Kd4 → Kd5). Como el peón negro de b7 limita sus casillas, las negras no pueden imitar el triángulo y caen en zugzwang.',
        antiExample: {
          label: 'Por qué falla 1. c6+?',
          explanation:
            'Empujar 1. c6+? permite 1...Kc8! y tras 2. cxb7+ Kxb7 las negras llegan al rincón y logran tablas por ahogado.',
        },
        checkpoint: {
          question:
            'Juegan blancas (Kd5, b6, c5 vs Kd7, b7). Si jugaran negras perderían. ¿Qué deben hacer las blancas?',
          options: [
            {
              label: 'Trazar un triángulo de 3 casillas (Ke5 → Kd4 → Kd5) para ceder el turno',
              feedback:
                '¡Exacto! Tres movimientos de rey devuelven la misma posición con turno de las negras, obligándolas a ceder paso.',
            },
            {
              label: 'Forzar la ruptura ahora mismo con 1. c6+',
              feedback:
                '1. c6+? Kc8! 2. cxb7+ Kxb7 deja escapar la victoria en unas tablas simples.',
            },
          ],
        },
        steps: [
          {
            prompt: 'Paso 1: Inicia la triangulación para volver a d5 con turno de las negras.',
            wrongHint: 'Muévete a e5 (o d4) para empezar el triángulo de tres casillas.',
            mistakeDemos: {
              c5c6: '1. c6+? permite a las negras escapar con 1...Kc8! y hacer tablas tras 2. cxb7+ Kxb7.',
            },
          },
          {
            prompt: 'Paso 2: Las negras atacan c5 con ...Kc6. Completa el segundo vértice de tu triángulo.',
            wrongHint: 'Ve a d4 (tras 1. Ke5) o a c4 (tras 1. Kd4) manteniendo defendido c5.',
          },
          {
            prompt: 'Paso 3: Las negras vuelven a d7. Regresa a d5: ¡misma posición, ahora juegan negras!',
            wrongHint: 'Vuelve a d5 para ceder la oposición y el zugzwang a las negras.',
          },
          {
            prompt: 'Paso 4: Las negras tuvieron que retirarse con ...Kc8. ¡Invade por d6!',
            wrongHint: 'Avanza a d6 para controlar las casillas de coronación.',
          },
        ],
      },
      'drill-1': {
        title: 'Aguantar con oposición distante',
        subtitle: 'Mantén un número impar de casillas (3) entre reyes en la misma columna',
        objectiveText: 'Toma la oposición distante y mantén las tablas durante 8 jugadas.',
        failureHint:
          'Solo 1...Ke7 toma la oposición distante (3 casillas libres entre e3 y e7). ¡Imita al rey blanco desde ahí!',
        successText: '¡Defensa perfecta! La oposición distante anuló el tiempo extra blanco.',
      },
      'drill-2': {
        title: 'Triangulación en el flanco de rey',
        subtitle: 'Aplica el triángulo en el flanco de rey sin empujar f6+ antes de tiempo',
        objectiveText: 'Triangula para ceder el turno a las negras y corona con seguridad.',
        failureHint:
          '1. f6+? Kf8! es tablas. Retrocede en triángulo (Kf4–Ke4–Ke5 o Kd4–Ke4–Ke5) para poner a las negras en zugzwang.',
        successText: '¡Ejecución limpia! La triangulación apartó al rey negro y decidió la partida.',
      },
      'drill-3': {
        title: 'Salto diagonal a la oposición',
        subtitle: 'Encuentra la única casilla de la 7.ª fila que da la oposición distante',
        objectiveText: 'Toma la oposición distante en la columna d y aguanta 8 jugadas.',
        failureHint:
          '1...Kd7 deja 3 casillas entre d3 y d7 con blancas por jugar: ¡cualquier otra jugada pierde!',
        successText: '¡Gran vista de finales! La oposición distante salvó una posición crítica.',
      },
      'drill-4': {
        title: 'Triangular con negras',
        subtitle: 'Gira el tablero y gana con un triángulo del rey desde el bando negro',
        objectiveText: 'Triangula alrededor de d4/e4/d5 y corona con seguridad.',
        failureHint:
          '¡No empujes ...c3+ aún! Haz un triángulo (...Ke4–...Kd5–...Kd4) para expulsar al rey blanco de d2.',
        successText: '¡Gran flexibilidad! Viste el mismo patrón de triangulación con las negras.',
      },
      'drill-5': {
        title: 'Las casillas minadas',
        subtitle: 'Usa el triángulo cuando ir directo a e3 o empujar e5 desperdicia la victoria',
        objectiveText: 'Cede el turno con 1. Kf3–Ke3–Kf4 y corona un peón.',
        failureHint:
          '1. e5+ empata tras 1...dxe5+, y 1. Ke3 permite 1...Ke5. Juega 1. Kf3! para responder 2. Ke3! a ...Ke5.',
        successText: '¡Maestría en finales! Kf3–Ke3–Kf4 dejó a las negras en zugzwang fatal.',
      },
    },
  },

  'king-before-pawn': {
    title: 'El rey delante del peón',
    subtitle: 'Lidera con tu rey y toma la oposición para coronar',
    badge: 'Final de peones',
    goalLabel: 'Objetivo: Ganar y defender',
    summary:
      'Aprende por qué el rey debe ir delante del peón, cómo usar un tiempo de reserva con el peón, flanquear al defensor y hacer tablas si el atacante empuja pronto.',
    levels: {
      theory: {
        title: 'Oposición y casillas clave',
        subtitle: 'Guía paso a paso para avanzar con el rey por delante',
        introText:
          'En finales de rey y peón, nunca tengas prisa por empujar el peón. Si avanzas e4 de inmediato, las negras se colocan delante en e6 y hacen tablas. Lidera siempre con tu rey para despejar el camino y tomar la oposición.',
        antiExample: {
          label: 'Por qué falla 1. e4?',
          explanation:
            'Empujar e4 de inmediato permite 1...Ke6! Las negras ocupan la casilla clave delante del peón y sostienen las tablas con la oposición.',
        },
        checkpoint: {
          question: 'Juegan blancas (Kd4, e3 vs Kd7). ¿Cuál es tu primera prioridad?',
          options: [
            {
              label: 'Colocar el rey delante del peón (Ke5 o Kd5)',
              feedback:
                '¡Correcto! Lidera siempre con el rey para ganar las casillas clave por delante de tu peón.',
            },
            {
              label: 'Empujar el peón enseguida (e4)',
              feedback:
                'Aún no: tras 1. e4?, las negras juegan 1...Ke6! y neutralizan a tu rey.',
            },
          ],
        },
        steps: [
          {
            prompt: 'Paso 1: Coloca tu rey delante del peón en lugar de avanzarlo.',
            wrongHint: 'No empujes el peón aún: lleva el rey a la 5.ª fila (Ke5 o Kd5) primero.',
            mistakeDemos: {
              e3e4: 'Avanzar e4 enseguida permite al rey negro ir a e6 delante del peón y lograr tablas.',
            },
          },
          {
            prompt: 'Paso 2: Las negras bloquean en e7. Usa tu tiempo de reserva con el peón para ceder el turno.',
            wrongHint: 'Empuja el peón una casilla a e4 para tomar la oposición.',
            mistakeDemos: {
              e5d4: 'Retirarse a d4 permite 2...Kd6, tomando la oposición y empatando.',
              e5f4: 'Volver a f4 permite 2...Kf6!, tomando la oposición y haciendo tablas.',
              d5d4: 'Retirarse a d4 permite 2...Kd6! con oposición y tablas fáciles.',
              d5c5: 'Ir a c5 permite 2...Ke6, frenando e4 y empatando.',
            },
          },
          {
            prompt: 'Paso 3: Las negras cedieron paso. Flanquea en diagonal para ganar las casillas clave de la 6.ª fila.',
            wrongHint: 'Avanza tu rey en diagonal a la 6.ª fila (Kf6 o Kc6).',
          },
          {
            prompt: 'Paso 4: Asegura la ruta de coronación en la 6.ª fila para que el peón corone sin problemas.',
            wrongHint: 'Mueve tu rey a e6 (o d6) para controlar el camino de coronación.',
          },
        ],
      },
      'drill-1': {
        title: 'Conversión en la columna c',
        subtitle: 'Aplica el principio básico en el flanco de dama',
        objectiveText: 'Corona tu peón con seguridad.',
        failureHint:
          'Dejaste escapar la victoria a tablas. Mantén tu rey delante del peón y evita el ahogado.',
        successText: '¡Bien jugado! Coronaste tu peón con seguridad.',
      },
      'drill-2': {
        title: 'El tiempo de reserva',
        subtitle: 'Cede el turno con el peón para romper la oposición directa',
        objectiveText: 'Usa tu tiempo de reserva con el peón y corona.',
        failureHint:
          'Perdiste la oposición ganadora. Mantén el rey en la 5.ª fila y cede el turno con el peón.',
        successText: '¡Gran control del tiempo! Ceder el turno obligó a apartarse al rey negro.',
      },
      'drill-3': {
        title: 'Flanqueo a las casillas clave',
        subtitle: 'Un avance descuidado empata: flanquea con tu rey en su lugar',
        objectiveText: 'Ocupa una casilla clave delante del peón y corona.',
        failureHint:
          'Avanzar c5 pronto permite empatar a las negras. Flanquea primero con Kb6 para tomar la casilla clave.',
        successText: '¡Exacto! Flanquear a b6 hizo imparable la coronación.',
      },
      'drill-4': {
        title: 'Sostener tablas con negras',
        subtitle: 'Cambia de bando y frena a un atacante cuyo peón no va suficientemente detrás',
        objectiveText: 'Toma la oposición y mantén las tablas durante 8 jugadas.',
        failureHint:
          'Cediste la oposición. Colócate justo frente al rey blanco (Kd7) e imita sus movimientos.',
        successText: '¡Defensa de manual! Tomar la oposición cerró el paso a las blancas.',
      },
      'drill-5': {
        title: 'Carrera desde lejos',
        subtitle: 'Lleva tu rey al centro antes de tocar el peón de e2',
        objectiveText: 'Adelántate al rey negro con el tuyo y corona con seguridad.',
        failureHint:
          'Empujar e4 pronto permite bloquear en e5/e6. Marcha con el rey a c4–d4 guardando el tiempo e2–e3.',
        successText: '¡Excelente criterio! Tu rey despejó el camino antes de mover el peón.',
      },
    },
  },

  'rook-pawn': {
    title: 'El peón de torre',
    subtitle: 'Por qué un peón extra de columna a o h suele ser tablas si el defensor llega a la esquina',
    badge: 'Final de peones',
    goalLabel: 'Objetivo: Ganar y defender',
    summary:
      'Aprende cómo un rey defensor logra tablas contra un peón a o h llegando a la esquina de ahogado o encerrando al rey atacante en a8, y cómo el atacante puede cortarle el paso.',
    levels: {
      theory: {
        title: 'El ahogado en la esquina',
        subtitle: 'Guía paso a paso para defender un peón de torre en el rincón',
        introText:
          'Con un peón central, llegar a la 6.ª fila delante del peón gana. Con un peón a o h no hay espacio para flanquear en el borde: si el rey defensor llega a la esquina (a8 o h8), el atacante no puede sacarlo sin ahogarlo.',
        antiExample: {
          label: 'Por qué alejarse hacia el centro falla',
          explanation:
            'Ir hacia el centro permite al rey blanco llegar a b7, sellando c8 y b8. Una vez fuera de la esquina, las negras pierden.',
        },
        checkpoint: {
          question: 'Juegan negras contra Kb4 y a5. ¿Adónde debe ir tu rey?',
          options: [
            {
              label: 'Directo hacia la esquina a8 (Kb7–Kb8–Ka8)',
              feedback:
                '¡Correcto! Cuando tu rey llega a a8/b8, las blancas nunca pueden expulsarte sin ahogarte.',
            },
            {
              label: 'Ir a d5 para luchar por la oposición en el centro',
              feedback:
                '¡La oposición no te salva si las blancas llegan a b7! Corre a b7 y a la esquina a8.',
            },
          ],
        },
        steps: [
          {
            prompt: 'Paso 1: Impide que las blancas lleguen a b7 acercándote a la esquina.',
            wrongHint: 'Mueve el rey a b7 para asegurar el camino hacia a8.',
            mistakeDemos: {
              c6d5: 'Ir a d5 permite a las blancas jugar 2. Kb5 y 3. Kb6, dejándote fuera de la esquina.',
              c6d6: 'Alejarte de la columna a da tiempo a las blancas para ocupar b7 y encerrarte fuera.',
            },
          },
          {
            prompt: 'Paso 2: Las blancas presionan con Kb5. Acércate a la esquina.',
            wrongHint: 'Retrocede a b8 para entrar en a8 después.',
            mistakeDemos: {
              b7c6: 'Retroceder a c6 permite 3. Ka6! Sigue hacia b8 y a8.',
            },
          },
          {
            prompt: 'Paso 3: Las blancas intentan encerrarte con Kb6. Entra directo en a8.',
            wrongHint: 'Métete en el rincón con Ka8.',
          },
          {
            prompt: 'Paso 4: Las blancas empujan a6. Solo hay una jugada legal: sal a b8.',
            wrongHint: 'Juega la única legal: Kb8.',
          },
          {
            prompt: 'Paso 5: Las blancas dan jaque con a7+. ¡Vuelve a a8 para que no puedan defender el peón sin ahogar!',
            wrongHint: 'Vuelve a a8: si las blancas juegan Ka6 es ahogado.',
          },
        ],
      },
      'drill-1': {
        title: 'Mantener la fortaleza en la esquina',
        subtitle: 'Llega a a8/b8 y oscila con paciencia hasta las tablas',
        objectiveText: 'Mantén las tablas en la esquina 8 jugadas (o fuerza ahogado).',
        failureHint:
          'No salgas de la zona a8/b8. Juega ...Kb7 y alterna entre a8 y b8.',
        successText: '¡Fortaleza cerrada! Contra un peón «a», la esquina es inexpugnable.',
      },
      'drill-2': {
        title: 'Encerrar al rey por delante',
        subtitle: 'Cuando el rey atacante queda atrapado delante de su peón de torre, ciérralo en la columna a',
        objectiveText: 'Encierra al rey blanco en la columna a para forzar ahogado.',
        failureHint:
          'Juega ...Kc7 y luego ...Kc8! Bloquear al rey blanco en la columna a fuerza ahogado.',
        successText: '¡Clásico truco de ahogado! El rey blanco quedó preso de su propio peón.',
      },
      'drill-3': {
        title: 'Cerrar la puerta al defensor',
        subtitle: 'Cambia a blancas y bloquea con el hombro al rey negro antes de empujar',
        objectiveText: 'Mantén al rey negro fuera de c8/b8/a8 y corona tu peón a.',
        failureHint:
          'Empujar a5 pronto permite a las negras llegar a c8 y empatar. Juega 1. Kb6 y 2. Kb7 para sellar la esquina.',
        successText: '¡Conversión limpia! Llegar a b7 cerró la puerta por completo.',
      },
      'drill-4': {
        title: 'Defensa contra el peón h',
        subtitle: 'Aplica la misma defensa de esquina en el flanco de rey con blancas',
        objectiveText: 'Llega a la esquina h1 y mantén las tablas durante 8 jugadas.',
        failureHint:
          '¡Solo 1. Ke2 llega a tiempo a g1/h1! Ir a la columna d permite ...Kf3 y ...Kg2.',
        successText: '¡Salvada agónica! Correr directo a e2–f1–g1–h1 salvó el final.',
      },
      'drill-5': {
        title: 'Hombro primero, peón después',
        subtitle: 'Solo una jugada de rey impide que las negras alcancen la esquina de tablas',
        objectiveText: 'Bloquea con el hombro al rey negro y corona tu peón a.',
        failureHint:
          'Empujar a5 o ir a c5 permite ...Kd7–c8–b8. ¡Juega 1. Kc6 para cortar el paso!',
        successText: '¡Bloqueo magistral! Kc6 cortó todos los caminos hacia c8.',
      },
    },
  },

  'rule-of-the-square': {
    title: 'Regla del cuadrado',
    subtitle: 'Calcula de un vistazo si un rey solo puede alcanzar a un peón pasado',
    badge: 'Final de peones',
    goalLabel: 'Objetivo: Ganar y defender',
    summary:
      'Traza mentalmente un cuadrado desde el peón hasta su fila de coronación para evaluar carreras al instante, incluyendo el salto inicial de dos casillas y obstáculos.',
    levels: {
      theory: {
        title: 'Entrar en el cuadrado',
        subtitle: 'Guía paso a paso para dar caza a un peón pasado',
        introText:
          'Dibuja un cuadrado desde el peón hasta su casilla de coronación: a5 está a 4 pasos de a1, así que el cuadrado abarca 4 columnas hasta la columna e (a5–a1–e1–e5). Si tu rey entra (o pisa el borde) en su turno, alcanza al peón.',
        antiExample: {
          label: 'Por qué apartarse falla',
          explanation:
            'Ir a g4 deja a tu rey fuera del cuadrado. Tras 1...a4 el nuevo cuadrado se encoge a la columna d y el peón corona.',
        },
        checkpoint: {
          question: 'Peón negro en a5, rey blanco en f4 (juegan blancas). ¿Lo alcanzan las blancas?',
          options: [
            {
              label: 'Sí: pisa ahora mismo el borde del cuadrado en la columna e (Ke4)',
              feedback:
                '¡Correcto! Al ser turno de las blancas, entrar en la columna e mete al rey en el cuadrado y detiene al peón.',
            },
            {
              label: 'No: f4 está demasiado lejos de la columna a',
              feedback:
                'Cuenta el cuadrado: de a5 a a1 hay 4 pasos, así que llega a la columna e. ¡Las blancas entran en esta jugada!',
            },
          ],
        },
        steps: [
          {
            prompt: 'Paso 1: Entra de inmediato en el cuadrado del peón de a5 antes de que avance.',
            wrongHint: 'Pisa la columna e (Ke4, Ke5 o Ke3) para entrar en el cuadrado.',
            mistakeDemos: {
              f4f5: 'Quedarte en la columna f permite 1...a4, encogiendo el cuadrado a la columna d fuera de tu alcance.',
              f4f3: 'Debes moverte lateralmente a la columna e ya: seguir en la f pierde la carrera.',
            },
          },
          {
            prompt: 'Paso 2: Las negras juegan ...a4, reduciendo el cuadrado a la columna d. Entra en ella (filas 1–4).',
            wrongHint: 'Muévete a d4, d3 o d2 para seguir dentro del cuadrado.',
            mistakeDemos: {
              e5d5: '¡d5 está por encima del cuadrado de a4 (filas 1–4)! Baja a d4 para seguir dentro.',
            },
          },
          {
            prompt: 'Paso 3: Las negras llegan a a3. Mantén el paso entrando en la columna c (filas 1–3).',
            wrongHint: 'Ve a c3, c2 o c1 para permanecer en el cuadrado de a3.',
            mistakeDemos: {
              d4c4: '¡c4 queda fuera del cuadrado de a3 (filas 1–3)! Baja en diagonal a c3.',
            },
          },
          {
            prompt: 'Paso 4: Las negras alcanzan a2. Pisa la columna b (Kb2 o Kb1) para frenar la coronación.',
            wrongHint: 'Mueve a b2 o b1 para controlar a2 y a1.',
          },
        ],
      },
      'drill-1': {
        title: 'Escapar del rey',
        subtitle: 'Comprueba primero el cuadrado y no pierdas tiempos trayendo tu rey',
        objectiveText: 'Empuja tu peón pasado y corona con seguridad.',
        failureHint:
          'Mover el rey pierde un tiempo y deja entrar al rey negro. ¡Empuja a5 de inmediato!',
        successText: '¡Carrera limpia! Tras 1. a5 las negras quedaron a una columna del cuadrado.',
      },
      'drill-2': {
        title: 'El salto desde la casilla inicial',
        subtitle: 'Desde su casilla inicial el peón salta dos pasos, reduciendo el cuadrado una fila extra',
        objectiveText: 'Usa el avance doble inicial para dejar atrás al rey negro.',
        failureHint:
          '1. h3 permite ...Kc5 dentro del cuadrado. ¡Salta dos casillas con 1. h4!',
        successText: '¡Buen ojo! Desde h2 el doble avance dejó fuera del cuadrado al rey negro.',
      },
      'drill-3': {
        title: 'Atrapar al peón con negras',
        subtitle: 'Entra en el cuadrado de inmediato antes de que escape el peón g',
        objectiveText: 'Entra en el cuadrado del peón de g4 y captúralo.',
        failureHint: 'No te alejes del peón. Entra en la columna d (Kd5 o Kd4).',
        successText: '¡Cazado a tiempo! Entrar en el cuadrado en la jugada 1 salvó la partida.',
      },
      'drill-4': {
        title: 'Obstáculo en el cuadrado',
        subtitle: 'Parece dentro del cuadrado, pero los peones bloqueados y tu rey cierran el paso',
        objectiveText: 'Aprovecha la casilla bloqueada f6 y corona tu peón h.',
        failureHint:
          'El peón negro de f6 estorba a su rey y tu peón f5 quita e6. ¡Empuja 1. h5 directo!',
        successText: '¡Gran cálculo! Comprueba siempre si hay obstáculos que impidan entrar al cuadrado.',
      },
      'drill-5': {
        title: 'La geometría de Réti',
        subtitle: 'Las blancas parecen perdidas contra h5: persigue dos metas a la vez',
        objectiveText: 'Alcanza el peón h o apoya tu peón c simultáneamente para hacer tablas.',
        failureHint:
          'Empujar c7 pierde ante ...Kb7. ¡Marcha en diagonal hacia ambos objetivos con 1. Kg7 y 2. Kf6!',
        successText: '¡Obra maestra! Los pasos diagonales permitieron alcanzar al peón negro o apoyar el propio.',
      },
    },
  },

  'building-a-bridge': {
    title: 'Construir el puente',
    subtitle: 'Escapa de los jaques y corona con el clásico puente de Lucena',
    badge: 'Final de torres',
    goalLabel: 'Objetivo: Ganar',
    summary:
      'Aleja al rey defensor con un jaque, coloca tu torre en la 4.ª fila para construir el puente, saca tu rey y bloquea los jaques por detrás.',
    levels: {
      theory: {
        title: 'El puente de Lucena',
        subtitle: 'Guía paso a paso para librarse de los jaques y coronar',
        introText:
          'En la posición de Lucena, tu rey está encerrado delante de su propio peón. Primero aleja al rey rival con un jaque y luego sitúa tu torre en la 4.ª fila para «construir un puente» que bloqueará los jaques por la espalda.',
        antiExample: {
          label: 'Por qué salir con el rey de inmediato falla',
          explanation:
            'Salir sin alejar al rey negro ni poner el escudo en la 4.ª fila permite que la torre negra dé jaques infinitos desde atrás.',
        },
        checkpoint: {
          question: 'Tu rey está encerrado en e8. ¿Cuál es el primer paso del puente de Lucena?',
          options: [
            {
              label: 'Alejar al rey negro del peón con un jaque (Rc1+)',
              feedback:
                '¡Sí! Empujar al rey negro una columna más lejos crea espacio para que salga tu rey.',
            },
            {
              label: 'Salir de inmediato con tu rey (Kf7)',
              feedback:
                '¡Pronto! Sin Rc1+ ni torre en la 4.ª fila, 1...Rf1+ y 2...Re1+ devuelven al rey a la casilla.',
            },
            {
              label: 'Subir la torre a la 4.ª fila enseguida (Ra4)',
              feedback:
                'Si no alejas primero al rey negro, 1...Kd6 ataca de inmediato tu peón de e7.',
            },
          ],
        },
        steps: [
          {
            prompt: 'Paso 1: Tu rey está encerrado en e8. Aleja al rey negro de la columna d con un jaque.',
            wrongHint: 'Da jaque primero por la columna c con Rc1+.',
            mistakeDemos: {
              e8f7: 'Salir de inmediato permite 1...Rf1+ y 2...Re1+ con jaques perpetuos. ¡Juega Rc1+ primero!',
              a1a4: 'Sin alejar antes al rey negro, ¡1...Kd6 ataca enseguida tu peón de e7!',
            },
          },
          {
            prompt: 'Paso 2: Ahora sube tu torre a la 4.ª fila para preparar el puente.',
            wrongHint: 'Coloca la torre en la 4.ª fila con Rc4.',
            mistakeDemos: {
              e8d7: '¡Saliste antes de construir el puente en la 4.ª fila! Ahora 2...Rd2+ da jaques infinitos.',
              c1c5: 'La 5.ª fila queda muy cerca del rey negro: el escudo ideal es la 4.ª fila (Rc4).',
            },
          },
          {
            prompt: 'Paso 3: Sal con tu rey para liberar la casilla de coronación.',
            wrongHint: 'Mueve tu rey fuera hacia d7.',
          },
          {
            prompt: 'Paso 4: Las negras dan jaque desde atrás. Baja hacia tu torre sin soltar la defensa del peón.',
            wrongHint: 'Sal del jaque hacia e6.',
          },
          {
            prompt: 'Paso 5: Sigue bajando en zigzag hacia la 4.ª fila defendiendo e7.',
            wrongHint: 'Muévete a d6 manteniendo defendido e7.',
          },
          {
            prompt: 'Paso 6: Un paso más hacia la 5.ª fila para que la torre pueda cubrirte.',
            wrongHint: 'Ve a e5: tu torre en la 4.ª fila ya está lista para cubrirte.',
          },
          {
            prompt: 'Paso 7: ¡Completa el puente! Cubre el jaque con tu torre para coronar en la siguiente.',
            wrongHint: 'Interpone tu torre en e4 para frenar los jaques.',
            mistakeDemos: {
              e5d4: '¡Seguir huyendo con el rey permite que sigan los jaques! Cubre el jaque en e4 con tu torre.',
            },
          },
        ],
      },
      'drill-1': {
        title: 'Puente en la columna d',
        subtitle: 'Ejecuta el clásico puente de Lucena en la columna d',
        objectiveText: 'Construye el puente y corona tu peón con seguridad.',
        failureHint:
          'Perdiste la ventaja ganadora. Aleja al rey rival con jaque, pon la torre en la 4.ª fila y baja el rey a cubrirse.',
        successText: '¡Técnica de Lucena de manual! Construiste el puente y coronaste sin problemas.',
      },
      'drill-2': {
        title: 'Puente en la columna c',
        subtitle: 'Aleja al rey negro y construye el puente en las columnas d o e',
        objectiveText: 'Aleja al rey negro, monta el puente en la 4.ª fila y corona.',
        failureHint:
          'Da jaque primero por la columna e para empujar al rey negro, y luego sube la torre a la 4.ª fila.',
        successText: '¡Conversión limpia! Levantaste el escudo en el flanco de dama.',
      },
      'drill-3': {
        title: 'Lucena con negras',
        subtitle: 'Gira el tablero y construye el puente en la 5.ª fila desde el bando negro',
        objectiveText: 'Construye el puente en la 5.ª fila y corona tu peón d.',
        failureHint:
          'Aleja al rey blanco con ...Rf8+, y coloca tu torre en la 5.ª fila antes de salir con tu rey.',
        successText: '¡Gran adaptación! Ejecutaste el puente de Lucena desde el lado negro.',
      },
      'drill-4': {
        title: 'Puente con peón de caballo',
        subtitle: 'Convierte un Lucena de peón b donde tu rey tiene espacio a ambos lados',
        objectiveText: 'Aleja al rey negro, construye el puente en la 4.ª fila y corona.',
        failureHint:
          'Expulsa al rey negro de la columna c con Rd1+ antes de colocar el escudo en la 4.ª fila.',
        successText: '¡Técnica precisa! Incluso junto al borde, el puente gana con limpieza.',
      },
      'drill-5': {
        title: 'Alcanzar Lucena primero',
        subtitle: 'Tu peón sigue en 6.ª: llévalo a la 7.ª y luego construye el puente',
        objectiveText: 'Prepara la posición de Lucena y corona con seguridad.',
        failureHint:
          'Usa un jaque de torre para apartar al rey negro, llevar tu rey a d8 y empujar d7.',
        successText: '¡Conversión magistral! Creaste el Lucena desde cero y ganaste.',
      },
    },
  },

  'cutting-off-the-king': {
    title: 'Cortar al rey',
    subtitle: 'Deja aislado al rey defensor lejos de tu peón pasado por una columna',
    badge: 'Final de torres',
    goalLabel: 'Objetivo: Ganar',
    summary:
      'Antes de empujar el peón pasado o acercar tu rey, usa tu torre para cortar el paso del rey defensor a lo largo de una columna o fila.',
    levels: {
      theory: {
        title: 'Corte por la columna',
        subtitle: 'Guía paso a paso para aislar al rey defensor',
        introText:
          'En finales de torres con peón de más, tu prioridad es cortar al rey rival. Si las negras alcanzan e6 y d6, la posición es tablas. Córtalo primero en la columna e y luego avanza rey y peón juntos.',
        antiExample: {
          label: 'Por qué empujar el peón pronto falla',
          explanation:
            'Avanzar d5 sin cortar antes al rey negro le deja saltar directo a e5 delante del peón y lograr tablas fáciles.',
        },
        checkpoint: {
          question: 'Tienes un peón pasado de ventaja en d4. ¿Qué debes hacer antes de avanzar?',
          options: [
            {
              label: 'Cortar al rey negro por la columna e (Re1)',
              feedback:
                '¡Exacto! Encerrar al rey rival en el flanco de rey da vía libre a tu rey y peón.',
            },
            {
              label: 'Empujar el peón pasado de inmediato (d5)',
              feedback:
                'Tras 1. d5?, las negras juegan 1...Ke5! y bloquean tu peón al instante.',
            },
          ],
        },
        steps: [
          {
            prompt: 'Paso 1: Impide que el rey negro cruce hacia el peón d cortándolo en la columna e.',
            wrongHint: 'No muevas peón ni rey aún: juega Re1 para cortar al rey negro.',
            mistakeDemos: {
              d4d5: 'Empujar d5 deja saltar al rey negro directo a e5 para bloquear con tablas.',
              d3c4: 'Adelantar el rey primero deja a las negras correr a e6/d6 y frenar el peón.',
            },
          },
          {
            prompt: 'Paso 2: Las negras dan jaque desde atrás. Avanza tu rey manteniendo la torre en e1.',
            wrongHint: 'Acerca el rey hacia el peón con Kc4.',
          },
          {
            prompt: 'Paso 3: Las negras clavan tu peón. Desclávate y despeja el camino avanzando.',
            wrongHint: 'Avanza con Kc5 para apoyar el empuje del peón.',
          },
          {
            prompt: 'Paso 4: Con el rey negro encerrado en el flanco de rey, empuja tu peón o avanza tu rey.',
            wrongHint: 'Empuja el peón con d5 (o avanza con Kc6).',
          },
        ],
      },
      'drill-1': {
        title: 'Corte en la columna d',
        subtitle: 'Encierra al rey negro en el flanco de dama y corona el peón e',
        objectiveText: 'Corta al rey negro y corona tu peón con seguridad.',
        failureHint:
          'Dejaste acercarse al rey negro o cediste tablas. Córtalo primero con tu torre en la columna d.',
        successText: '¡Técnica clínica! Cortar al rey hizo la coronación muy sencilla.',
      },
      'drill-2': {
        title: 'Corte horizontal',
        subtitle: 'Corta al rey negro por una fila o columna antes de marchar con el rey',
        objectiveText: 'Mantén al rey negro lejos del peón c y corona con seguridad.',
        failureHint:
          'Si avanzas el rey primero, las negras corren a d6–c5. Córtalo primero en la columna d o la 6.ª fila.',
        successText: '¡Gran control! Aislar al rey negro volvió imparable el peón.',
      },
      'drill-3': {
        title: 'Barrera de dos columnas',
        subtitle: 'Corta al rey lejos de tu peón b para evitar cualquier contrajuego',
        objectiveText: 'Aísla al rey negro y corona tu peón b con seguridad.',
        failureHint:
          'No dejes cruzar al rey negro al flanco de dama. Sitúa tu torre en la columna d o e antes de avanzar.',
        successText: '¡Conversión suave! Mantener una barrera ancha dejó sin recursos a las negras.',
      },
      'drill-4': {
        title: 'Cortar con negras',
        subtitle: 'Gana desde el bando negro encerrando al rey blanco',
        objectiveText: 'Corta al rey blanco por la columna d y corona tu peón e.',
        failureHint: 'Coloca tu torre en la columna d (Rd8) para evitar que el rey blanco se acerque a e5.',
        successText: '¡Victoria limpia con negras! El rey blanco quedó bloqueado fuera.',
      },
      'drill-5': {
        title: 'Empujar atrás y luego cortar',
        subtitle: 'El rey negro ya está pegado al peón: aléjalo primero',
        objectiveText: 'Aleja al rey negro del peón e y corona con seguridad.',
        failureHint:
          'Usa un jaque de torre (Ra6+) para apartar al rey negro y dar espacio a tu rey y peón.',
        successText: '¡Técnica decisiva! Alejar al rey abrió el camino hacia la coronación.',
      },
    },
  },

  'philidor-position': {
    title: 'Posición de Philidor',
    subtitle: 'Sostén un final de torre con peón de menos usando la defensa de la 6.ª fila',
    badge: 'Final de torres',
    goalLabel: 'Objetivo: Tablas',
    summary:
      'Corta al rey atacante en la 6.ª (o 3.ª) fila, espera con paciencia a que avance el peón y solo entonces baja tu torre detrás del rey para dar jaques continuos.',
    levels: {
      theory: {
        title: 'El corte en la 6.ª fila',
        subtitle: 'Guía paso a paso del método defensivo de Philidor',
        introText:
          'La posición de Philidor es la base de la defensa en finales de torres. Mantén tu torre en la 6.ª (o 3.ª) fila para cortar al rey rival. Solo cuando el peón avance a la 6.ª fila debes bajar la torre detrás de su rey para dar jaques interminables.',
        antiExample: {
          label: 'Por qué bajar demasiado pronto falla',
          explanation:
            'Si bajas a la última fila mientras el peón sigue en e5, el rey blanco entra directo en la 6.ª fila (e6) y consigue refugio seguro.',
        },
        checkpoint: {
          question: 'Juegan negras (peón en e5, rey blanco en d4). ¿Cómo frenas al rey blanco?',
          options: [
            {
              label: 'Colocar tu torre en la 6.ª fila para cortar al rey (Ra6)',
              feedback:
                '¡Exacto! Sostén la 6.ª fila hasta que jueguen e6; solo entonces baja por detrás a dar jaques.',
            },
            {
              label: 'Bajar directo a la 1.ª fila para dar jaques por detrás (Ra1)',
              feedback:
                '¡Demasiado pronto! El rey blanco simplemente subirá a e6 protegido por su peón.',
            },
          ],
        },
        steps: [
          {
            prompt: 'Paso 1: Corta al rey blanco para que no pueda pisar la 6.ª fila.',
            wrongHint: 'Coloca tu torre en la 6.ª fila con Ra6.',
            mistakeDemos: {
              a8a1: '¡Bajar a la 1.ª fila tan pronto entrega la 6.ª fila directamente al rey blanco!',
            },
          },
          {
            prompt: 'Paso 2: Las blancas acercan el rey. Espera con paciencia en la 6.ª fila; no bajes aún.',
            wrongHint: 'Espera en la 6.ª fila (Rb6, Rg6 o Rh6).',
            mistakeDemos: {
              a6a1: '¡Aún no! El peón sigue en e5, así que dejar la 6.ª fila permite al rey blanco ir a d6.',
              e8e7: 'Ir a e7 cae en 2. Rc7+!, alejando a tu rey de la defensa.',
            },
          },
          {
            prompt: 'Paso 3: Las blancas avanzaron el peón a e6, ¡quitando el refugio a su rey! Baja tu torre a la 1.ª fila.',
            wrongHint: 'Ahora que el peón está en e6, baja la torre a la 1.ª fila (b1/g1/h1).',
            mistakeDemos: {
              b6a6: 'Cuando el peón llega a e6 ya no sirve seguir en la 6.ª fila: ¡baja a la 1.ª de inmediato!',
            },
          },
          {
            prompt: 'Paso 4: Las blancas amenazan abrirse paso. Empieza a dar jaques por detrás sin descanso.',
            wrongHint: 'Da jaque por detrás en la columna d con Rd1+.',
          },
        ],
      },
      'drill-1': {
        title: 'Defensa en la columna d',
        subtitle: 'Mantén la clásica estructura de Philidor en la columna d',
        objectiveText: 'Sostén una evaluación de tablas 10 jugadas (o alcanza tablas teóricas).',
        failureHint:
          'Perdiste la posición de tablas. Corta al rey en la 6.ª fila primero y baja detrás solo cuando el peón alcance la 6.ª.',
        successText: '¡Defensa sólida! Neutralizaste a Stockfish con la técnica de Philidor.',
      },
      'drill-2': {
        title: 'Tomar la 6.ª fila con seguridad',
        subtitle: 'Activa tu torre a la 6.ª fila sin caer bajo el ataque del peón',
        objectiveText: 'Asegura la 6.ª fila y sostén las tablas durante 10 jugadas.',
        failureHint:
          'Mantén la torre fuera de las casillas atacadas por c5. Colócala en h6 o a6 y espera al avance del peón.',
        successText: '¡Ejecución limpia! Dejaste al rey blanco fuera de la 6.ª fila.',
      },
      'drill-3': {
        title: 'Defender con blancas (3.ª fila)',
        subtitle: 'Aplica la misma idea de Philidor desde el bando blanco por la 3.ª fila',
        objectiveText: 'Corta al rey negro en la 3.ª fila y aguanta 10 jugadas.',
        failureHint:
          'Juega Ra3 para apartar al rey negro de la 3.ª fila y baja a la 8.ª solo tras ...e3.',
        successText: '¡Bien defendido! El Philidor en la 3.ª fila funciona igual con blancas.',
      },
      'drill-4': {
        title: 'Paciencia ante un peón en 4.ª',
        subtitle: 'No entres en pánico con jaques prematuros mientras el peón esté lejos',
        objectiveText: 'Mantén la 6.ª fila con paciencia y sostén las tablas 10 jugadas.',
        failureHint:
          'Evita jaques inútiles que ayudan al rey blanco a subir. Ancla tu torre en la 6.ª fila.',
        successText: '¡Gran paciencia! La barrera en la 6.ª fila impidió todo progreso.',
      },
      'drill-5': {
        title: 'Corte en el último segundo',
        subtitle: 'El rey blanco ya está en e5 y amenaza Ke6: frénalo de inmediato',
        objectiveText: 'Impide Ke6 al instante y sostén las tablas 10 jugadas.',
        failureHint:
          'Dar jaque ahora deja al rey blanco pasar a d6 o e6. Corta la 6.ª fila ya con Ra6.',
        successText: '¡Defensa aguda! Tomar la 6.ª fila a tiempo salvó la partida.',
      },
    },
  },

  'side-defense': {
    title: 'Defensa lateral',
    subtitle: 'Haz tablas dando jaques desde el lado largo cuando tu rey está cortado',
    badge: 'Final de torres',
    goalLabel: 'Objetivo: Tablas',
    summary:
      'Cuando tu rey queda atrapado en el lado corto de un peón pasado, lleva tu torre al lado largo (al menos a 3 columnas) y da jaques laterales sin fin.',
    levels: {
      theory: {
        title: 'Jaques desde el lado largo',
        subtitle: 'Guía paso a paso de los jaques laterales de torre',
        introText:
          'Cuando tu rey queda cortado en el lado corto de un peón avanzado, la defensa pasiva pierde. Envía tu torre al lado largo —al menos a tres columnas de distancia del peón— para que el rey enemigo nunca pueda esconderse de tus jaques.',
        antiExample: {
          label: 'Por qué quedarse en el lado corto falla',
          explanation:
            'Quedarse pasivo en el lado corto da tiempo a las blancas para Rd8+ y f7, dejando tu torre demasiado cerca del rey para dar jaques efectivos.',
        },
        checkpoint: {
          question: 'Tu rey está encerrado en h8 (el lado corto). ¿Adónde debe ir tu torre?',
          options: [
            {
              label: 'Cruzar al lado largo (columnas a/b/c), al menos a 3 columnas de distancia',
              feedback:
                '¡Correcto! Dar jaques desde al menos 3 columnas garantiza que el rey blanco nunca escape.',
            },
            {
              label: 'Quedarse en la columna g y defender pasivamente',
              feedback:
                'El juego pasivo en el lado corto pierde ante Rd8+ y f7 — tu torre necesita distancia en el lado largo.',
            },
          ],
        },
        steps: [
          {
            prompt: 'Paso 1: Tu torre está apretada en el lado corto (columna g). Crúzala al lado largo (mínimo 3 líneas del peón f).',
            wrongHint: 'Mueve la torre al lado largo (Ra2, Rb2 o Rc2) para ganar distancia de jaque.',
            mistakeDemos: {
              g2g5: '¡Quedarse en el lado corto permite a las blancas 2. Rd8+ y 3. f7 con ataque ganador!',
              g2g1: '¡Cuidado! La torre blanca de d1 defiende g1.',
            },
          },
          {
            prompt: 'Paso 2: Las blancas empujan el peón a f7. Empieza enseguida los jaques laterales.',
            wrongHint: 'Da jaque por la 6.ª fila con tu torre.',
          },
          {
            prompt: 'Paso 3: Las blancas avanzan hacia la coronación. Sigue dando jaques laterales.',
            wrongHint: 'Vuelve a dar jaque en la 7.ª fila.',
          },
          {
            prompt: 'Paso 4: Las blancas vuelven a f6. Continúa el jaque perpetuo para impedir todo progreso.',
            wrongHint: 'Da jaque de nuevo en la 6.ª fila para mantener al rey bajo jaques continuos.',
          },
        ],
      },
      'drill-1': {
        title: 'Lado largo en el flanco de rey',
        subtitle: 'Pasa tu torre al flanco de rey y da jaques desde lejos',
        objectiveText: 'Mantén evaluación de tablas 10 jugadas (o alcanza tablas teóricas).',
        failureHint:
          'Perdiste las tablas. Traslada la torre al lado largo (columna g o h) de inmediato y da jaques laterales.',
        successText: '¡Gran defensa! Los jaques del lado largo neutralizaron a Stockfish.',
      },
      'drill-2': {
        title: 'Cambio temprano al lado largo',
        subtitle: 'Lleva tu torre a la columna a antes de que avance el peón f',
        objectiveText: 'Pasa tu torre al lado largo y aguanta las tablas 10 jugadas.',
        failureHint:
          'No te quedes pasivo en la columna g. Pasa tu torre ya a la columna a para dar jaques laterales.',
        successText: '¡Defensa limpia! Llegar pronto al lado largo frenó el plan blanco.',
      },
      'drill-3': {
        title: 'Defensa lateral con blancas',
        subtitle: 'Haz tablas desde el lado blanco cuando te cortan en el flanco de dama',
        objectiveText: 'Lleva tu torre al lado largo del flanco de rey y resiste 10 jugadas.',
        failureHint:
          'Tu torre en b7 está muy cerca del rey negro. Crúzala a la columna g o h para jaques efectivos.',
        successText: '¡Bien aguantado! Los jaques del lado largo funcionan con cualquier color.',
      },
      'drill-4': {
        title: 'Elegir el lado más largo',
        subtitle: 'Con un peón d, el flanco de rey da más distancia para jaques que el de dama',
        objectiveText: 'Transfiere tu torre a la columna g/h y aguanta 10 jugadas.',
        failureHint:
          '¡Aquí las columnas a/b/c son el lado corto! Cruza tu torre a la columna g o h para máxima distancia.',
        successText: '¡Buen juicio! Elegir el lado más largo dejó sin escondite al rey blanco.',
      },
      'drill-5': {
        title: 'Bajo amenaza inmediata',
        subtitle: 'Las blancas amenazan Rg7+ y e7: encuentra contrajuego activo en el lado largo ya',
        objectiveText: 'Da jaques activos en el lado largo y aguanta las tablas 10 jugadas.',
        failureHint:
          'La defensa pasiva pierde ante Rg7+ y e7. Usa jaques activos (...Rf1+) o pasa ya a la columna a.',
        successText: '¡Defensa decisiva! El contrajuego activo salvó un final agudo.',
      },
    },
  },

  'deflection-and-removing-defender': {
    title: 'Desviación y eliminación del defensor',
    subtitle: 'Atrae fuera a los defensores clave o destrúyelos para romper la posición',
    badge: 'Motivos tácticos',
    goalLabel: 'Objetivo: Ganar',
    summary:
      'Detecta piezas sobrecargadas con demasiadas tareas defensivas, desvíalas con sacrificios forzados y elimina a las defensoras de casillas de mate.',
    levels: {
      theory: {
        title: 'Desviación vs eliminación',
        subtitle: 'Guía paso a paso para eliminar a un defensor crítico de la última fila',
        introText:
          'Las piezas defensoras suelen cumplir dos funciones a la vez. Cuando una pieza está sobrecargada, puedes eliminarla directamente o desviarla con un sacrificio. Aquí la torre blanca de d1 es la única defensora de la 1.ª fila: capturarla destruye la defensa al instante.',
        antiExample: {
          label: 'Por qué las jugadas pasivas dejan escapar al defensor',
          explanation:
            'Hacer una jugada de espera da tiempo a las blancas para abrir aire con h3, salvando al rey y acabando con la táctica.',
        },
        checkpoint: {
          question: '¿Cuál es la función táctica del sacrificio de dama negra en d1?',
          options: [
            {
              label: 'Elimina al único defensor de la última fila y fuerza el mate',
              feedback:
                '¡Correcto! Tomar en d1 deja a las blancas sin defensa en la 1.ª fila, forzando 2. Qe1 Qxe1#.',
            },
            {
              label: 'Gana un peón en el flanco de dama',
              feedback:
                'El sacrificio fuerza directamente el jaque mate en la jugada siguiente.',
            },
          ],
        },
        steps: [
          {
            prompt: 'Paso 1: Destruye al defensor de la última fila capturando la torre en d1 con jaque.',
            wrongHint: 'Juega 1...Qxd1+ sacrificando la dama para eliminar al defensor.',
          },
          {
            prompt: 'Paso 2: Recaptura en e1 con tu dama para dar jaque mate.',
            wrongHint: 'Juega 2...Qxe1# para rematar el mate.',
          },
        ],
      },
      'drill-1': {
        title: 'Guardia sobrecargado en la última fila',
        subtitle: 'La torre negra de d8 está atada a la 8.ª fila: golpea en d7',
        objectiveText: 'Explota la sobrecarga de Rd8 con 1. Rxd7! y gana con claridad.',
        failureHint:
          'Juega 1. Rxd7! Si 1...Rxd7 entonces 2. Re8# es jaque mate, así que las negras pierden la dama.',
        successText: '¡Sobrecarga decisiva! Rd8 no podía defender d7 y la última fila a la vez.',
      },
      'drill-2': {
        title: 'Desviación de dama de Anastasia',
        subtitle: 'Sacrifica tu dama en h7 para desviar al rey hacia el pasillo abierto',
        objectiveText: 'Sacrifica en h7 y da mate con la torre.',
        failureHint: 'Juega 1. Qxh7+! Kxh7 2. Rh3# con el caballo en e7 cortando g8 y g6.',
        successText: '¡Pura belleza táctica! La desviación en h7 creó el mate de Anastasia.',
      },
      'drill-3': {
        title: 'Desviación de torre sobrecargada',
        subtitle: 'Sacrifica en f7 para desviar a la torre negra y forzar mate en 3',
        objectiveText: 'Juega 1. Qxf7+! desviando a la torre negra y da mate en 3.',
        failureHint:
          'Juega 1. Qxf7+! Tras 1...Rxf7 2. Re8+ Rf8 3. Rxf8# el caballo en g5 sella la victoria.',
        successText: '¡Desviación magistral! La torre sobrecargada no pudo sostener la última fila.',
      },
    },
  },

  'discovered-and-double-check': {
    title: 'Jaque descubierto y jaque doble',
    subtitle: 'Desata baterías ocultas, jaques dobles y el imparable molinillo',
    badge: 'Motivos tácticos',
    goalLabel: 'Objetivo: Ganar',
    summary:
      'Descubre por qué el jaque doble paraliza al rival obligando a mover al rey, arma baterías imparables y barre piezas enteras con el clásico molinillo.',
    levels: {
      theory: {
        title: 'El poder del jaque doble',
        subtitle: 'Guía paso a paso de los jaques dobles imparables',
        introText:
          'Un ataque descubierto ocurre cuando mover una pieza libera el ataque de otra detrás de ella. Si ambas dan jaque a la vez, es jaque doble. En un jaque doble, el rival no puede cubrirse ni capturar a ambas: el rey debe moverse.',
        antiExample: {
          label: 'Por qué un jaque simple se puede bloquear',
          explanation:
            'Un jaque simple con 1. Nd8+? permite bloquear o capturar con 1...Rf7, rompiendo la combinación al instante.',
        },
        checkpoint: {
          question: 'Ante un jaque doble, ¿qué opciones defensivas existen?',
          options: [
            {
              label: 'Solo mover el rey: es imposible bloquear o capturar dos piezas a la vez',
              feedback:
                '¡Correcto! Capturar una pieza deja la otra dando jaque, así que el rey debe huir.',
            },
            {
              label: 'El rey puede enrocar para salir del jaque',
              feedback:
                'Enrocar estando en jaque es siempre ilegal en ajedrez.',
            },
          ],
        },
        steps: [
          {
            prompt: 'Paso 1: Desata el jaque doble saltando a h6 con tu caballo.',
            wrongHint: 'Juega 1. Nh6+ dando jaque con el caballo y la dama.',
          },
          {
            prompt: 'Paso 2: Sacrifica la dama en g8 con apoyo del caballo en h6.',
            wrongHint: 'Juega 2. Qg8+ forzando la captura de la torre.',
          },
          {
            prompt: 'Paso 3: Da el mate de la coz con tu caballo en f7.',
            wrongHint: 'Juega 3. Nf7# para completar el jaque mate.',
          },
        ],
      },
      'drill-1': {
        title: 'Mate por jaque doble descubierto',
        subtitle: 'Mueve el caballo dando jaque doble para forzar mate en 2',
        objectiveText: 'Da jaque doble con 1. Nxf8+ y da mate en h7.',
        failureHint:
          'Juega 1. Nxf8+! (Bc1 cubre h6). Tras 1...Kg8 o 1...Kh8, remata con 2. Qh7#.',
        successText: '¡Jaque doble letal! Dama y caballo dieron mate sin réplica.',
      },
      'drill-2': {
        title: 'Jaque descubierto gana la dama',
        subtitle: 'Libera un jaque en la columna e atacando a la dama negra a la vez',
        objectiveText: 'Juega 1. Nd3+! para descubrir jaque y ganar la dama negra.',
        failureHint:
          'Juega 1. Nd3+! Re1 da jaque al rey mientras tu caballo ataca la dama en b4.',
        successText: '¡Ataque descubierto limpio! El rey no pudo salvar a su dama.',
      },
      'drill-3': {
        title: 'El molinillo',
        subtitle: 'Alterna jaques descubiertos con alfil y torre para ganar la dama negra',
        objectiveText: 'Inicia el molinillo con 1. Rxf7+! y captura la dama en c7.',
        failureHint:
          'Juega 1. Rxf7+! Kg8 (Rxf7 es ilegal por Bf6) 2. Rg7+! Kh8 3. Rxc7+ ganando la dama.',
        successText: '¡Molinillo clásico! Alfil y torre arrasaron la posición negra.',
      },
      'drill-4': {
        title: 'El jaque doble inmortal',
        subtitle: 'Sacrifica la dama en d8 para desencadenar un mate en 3 por jaque doble',
        objectiveText: 'Encuentra el sacrificio de dama y remata con jaque doble en 3 jugadas.',
        failureHint:
          'Juega 1. Qd8+! Kxd8 2. Bg5+! (jaque doble). Tras 2...Kc7 juega 3. Bd8#, o tras 2...Ke8 juega 3. Rd8#.',
        successText: '¡Precisión de gran maestro! El jaque doble de Reti–Tartakower dio mate.',
      },
    },
  },

  'forks-and-double-attacks': {
    title: 'Horquillas y ataques dobles',
    subtitle: 'Ataca dos objetivos a la vez con caballos, peones y damas',
    badge: 'Motivos tácticos',
    goalLabel: 'Objetivo: Ganar y defender',
    summary:
      'Domina la geometría de las horquillas de caballo, casillas débiles como c7 y f7, ataques dobles de dama con amenaza de mate y desvíos tácticos.',
    levels: {
      theory: {
        title: 'Geometría de la horquilla de caballo',
        subtitle: 'Guía paso a paso de una horquilla a rey y torre en c7',
        introText:
          'Una horquilla ocurre cuando una sola pieza ataca dos o más objetivos a la vez. Los caballos son los más letales porque saltan obstáculos y sus jaques no se pueden bloquear. Casillas como c7 y f7 suelen hacer doble a rey y torre.',
        antiExample: {
          label: 'Por qué falla saltar a una casilla defendida',
          explanation:
            'Saltar a b5 sin preparación permite a las negras golpear el centro con 1...d5, tomando el control y dejando varado al caballo.',
        },
        checkpoint: {
          question: '¿Por qué un jaque doble de caballo suele ser más peligroso que el de alfil o torre?',
          options: [
            {
              label: 'Los jaques de caballo no se pueden bloquear; el rey debe moverse o capturarlo',
              feedback:
                '¡Exacto! El caballo salta en forma de L y ninguna pieza puede interponerse en su camino.',
            },
            {
              label: 'Los caballos valen más que los alfiles',
              feedback:
                'Caballos y alfiles tienen el mismo valor material (3 puntos). El peligro proviene de su salto único.',
            },
          ],
        },
        steps: [
          {
            prompt: 'Paso 1: Salta a c7 con el caballo para hacer horquilla al rey en e8 y la torre en a8.',
            wrongHint: 'Juega 1. Nc7+ para atacar tanto al rey como a la torre.',
          },
          {
            prompt: 'Paso 2: El rey negro salió del jaque. Captura la torre indefensa en a8.',
            wrongHint: 'Juega 2. Nxa8 para ganar la torre.',
          },
        ],
      },
      'drill-1': {
        title: 'Horquilla señuelo hacia el mate',
        subtitle: 'Captura la dama y castiga la recaptura con mate del pasillo',
        objectiveText: 'Captura la dama con 1. Nxd5 e impón tu ventaja decisiva.',
        failureHint:
          'Juega 1. Nxd5! Tomar la dama gana limpio porque 1...Rxd5 permite 2. Re8# mate del pasillo.',
        successText: '¡Visión táctica limpia! La amenaza en la última fila ganó la dama.',
      },
      'drill-2': {
        title: 'Ataque doble de dama',
        subtitle: 'Da jaque al rey atacando al mismo tiempo al alfil indefenso en b4',
        objectiveText: 'Juega 1. Qa4+! para hacer horquilla a rey y alfil.',
        failureHint: 'Juega 1. Qa4+! dando jaque mientras atacas al alfil sin defensa en b4.',
        successText: '¡Ataque doble demoledor! Las negras no pudieron salvar rey y alfil.',
      },
      'drill-3': {
        title: 'Neutralizar la amenaza de horquilla',
        subtitle: 'Las blancas amenazan una horquilla real en c7 — elimina el caballo antes',
        objectiveText: 'Contrarresta las amenazas blancas y mantén la igualdad 6 jugadas.',
        failureHint:
          'Juega 1...Bxc5! o 1...Qxd4! neutralizando al activo caballo blanco antes de que llegue a c7.',
        successText: '¡Sólido criterio defensivo! Eliminar el caballo anuló todas las horquillas.',
      },
      'drill-4': {
        title: 'La horquilla real de caballo',
        subtitle: 'Haz horquilla a rey y dama en f6, usando la columna e abierta',
        objectiveText: 'Juega 1. Nf6+! para atacar a rey y dama a la vez.',
        failureHint: 'Juega 1. Nf6+! Si 1...gxf6 entonces 2. Rxe8+ gana la dama limpiamente.',
        successText: '¡Horquilla real magistral! Capturar el caballo permite un jaque letal de torre.',
      },
    },
  },

  'pins-and-skewers': {
    title: 'Clavadas y enfiladas',
    subtitle: 'Paraliza piezas rivales y atraviesa objetivos de alto valor',
    badge: 'Motivos tácticos',
    goalLabel: 'Objetivo: Ganar',
    summary:
      'Explota clavadas absolutas y relativas, acumula presión sobre defensores inmovilizados, ejecuta enfiladas (rayos X) contra piezas alineadas y rompe con clavadas cruzadas.',
    levels: {
      theory: {
        title: 'La clavada absoluta',
        subtitle: 'Guía paso a paso para acumular presión sobre una pieza inmovilizada',
        introText:
          'Una clavada ocurre cuando una pieza no puede moverse sin exponer otra más valiosa detrás. En una clavada absoluta protege al rey y moverla es ilegal. Aquí el alfil negro en e7 está congelado delante del rey en e8. Regla clave: no te precipites a cambiar; suma más atacantes sobre la pieza clavada.',
        antiExample: {
          label: 'Por qué un cambio apresurado pierde la ventaja',
          explanation:
            'Cambiar de inmediato con 1. Rxe7+? Kxe7 simplifica a un final de peones tablas en vez de ganar el alfil clavado.',
        },
        checkpoint: {
          question: 'Las blancas tienen torre en e1 clavando al alfil negro e7 contra su rey e8. ¿Cuál es el plan ganador?',
          options: [
            {
              label: 'Avanzar el peón 1. d6! para sumar un segundo atacante sobre e7; cuando el rey se aparte, 2. dxe7+ gana el alfil clavado',
              feedback:
                '¡Exacto! Una pieza clavada no puede huir, así que añadir otro atacante gana material.',
            },
            {
              label: 'Cambiar de inmediato con 1. Rxe7+',
              feedback:
                'Cambiar libera la tensión y permite al rey negro recapturar en e7, dejando un final de peones tablas.',
            },
          ],
        },
        steps: [
          {
            prompt: 'Paso 1: El alfil negro en e7 tiene clavada absoluta. Avanza el peón a d6 para atacar al alfil clavado.',
            wrongHint: 'Juega 1. d6 para sumar un segundo atacante sobre el alfil clavado.',
          },
          {
            prompt: 'Paso 2: El rey negro se apartó a d8, pero el alfil en e7 sigue clavado y atacado. ¡Captúralo con jaque!',
            wrongHint: 'Juega 2. dxe7+ para ganar el alfil clavado.',
          },
        ],
      },
      'drill-1': {
        title: 'Explotar al defensor paralizado',
        subtitle: 'El alfil de e6 está clavado contra el rey: captúralo con tu alfil',
        objectiveText: 'Aprovecha la clavada en la columna e con 1. Bxe6 y gana con claridad.',
        failureHint: 'Juega 1. Bxe6! Si 1...fxe6, entonces 2. Qxe6+ Qe7 3. Qxe7#.',
        successText: '¡Ejecución brillante! El alfil clavado no podía defenderse.',
      },
      'drill-2': {
        title: 'Enfilada en la gran diagonal',
        subtitle: 'Da jaque al rey en la gran diagonal y gana la torre detrás',
        objectiveText: 'Enfila rey y torre en la diagonal a8–h1 y captura la torre.',
        failureHint: 'Juega 1. Bf3+! Tras apartarse el rey negro, captura la torre con 2. Bxa8.',
        successText: '¡Gran visión diagonal! La enfilada ganó una torre entera.',
      },
      'drill-3': {
        title: 'Clavada contra el rey para mate',
        subtitle: 'Usa el peón f7 absolutamente clavado para dar mate en 1',
        objectiveText: 'Aprovecha la clavada del peón f7 para dar mate en 1 jugada.',
        failureHint:
          '¡Juega 1. Qxg6#! Las negras no pueden 1...fxg6 porque f7 está clavado por Bc4, y la torre de h3 ya cubre h8: jaque mate en una.',
        successText: '¡Clavada mortal! El peón f7 paralizado dejó indefensas a las negras.',
      },
      'drill-4': {
        title: 'Ruptura con clavada cruzada',
        subtitle: 'Ataca al caballo blanco clavado en c3, demoliendo el flanco de dama',
        objectiveText: 'Explota la clavada en c3 con 1...Bxc3 (o 1...Rxc3+) y gana material.',
        failureHint:
          '¡El caballo blanco en c3 está clavado contra rey y dama! Juega 1...Bxc3! (o 1...Rxc3+ 2. bxc3 Bxc3).',
        successText: '¡Destrucción por clavada cruzada! El caballo sobrecargado colapsó.',
      },
    },
  },

  zwischenzug: {
    title: 'Jugada intermedia (Zwischenzug)',
    subtitle: 'Rompe recapturas automáticas con letales jugadas intermedias',
    badge: 'Motivos tácticos',
    goalLabel: 'Objetivo: Ganar',
    summary:
      'Aprende cómo un jaque intermedio o contraataque con ganancia de tiempo rompe secuencias esperadas, convierte cambios iguales en victorias y castiga recapturas mecánicas.',
    levels: {
      theory: {
        title: 'El jaque intermedio',
        subtitle: 'Guía paso a paso para intercalar un jaque antes de recapturar',
        introText:
          'Un Zwischenzug (jugada intermedia) es una jugada inesperada que se intercala antes de una recaptura o cambio de damas automático. Si cambias damas directo con 1. Qxd5?, las negras intercalan 1...Rxe1+ y luego recapturan en d5 con ...cxd5, dejando a las blancas una torre entera por debajo. Intercalar 1. Rxe8+! primero gana una torre entera con jaque.',
        antiExample: {
          label: 'Por qué cambiar damas de inmediato no gana',
          explanation:
            'Jugar automáticamente 1. Qxd5? permite a las negras intercalar 1...Rxe1+ 2. Kh2 cxd5, ganando una torre entera y dando la vuelta a la partida.',
        },
        checkpoint: {
          question:
            'Juegan blancas (Qd4, Re1 vs Qd5, Re8, peón en c6). ¿Por qué jugar 1. Rxe8+ en lugar de 1. Qxd5?',
          options: [
            {
              label: '1. Rxe8+ gana una torre entera con jaque, y después las blancas aún pueden cambiar damas en d5',
              feedback:
                '¡Exacto! Como 1. Rxe8+ es jaque, las negras no tienen tiempo de salvar la torre de e8; tras 1...Kh7 2. Qxd5 cxd5 las blancas siguen con una torre entera de ventaja.',
            },
            {
              label: '1. Rxe8+ es jaque mate inmediato',
              feedback:
                'El rey negro escapa a h7, pero las blancas ganan la torre de e8 con jaque y mantienen una torre entera de ventaja cuando se cambian las damas.',
            },
          ],
        },
        steps: [
          {
            prompt: 'Paso 1: En vez de cambiar damas en d5, ¡intercala el jaque intermedio en e8!',
            wrongHint: 'Juega primero 1. Rxe8+: no cambies damas todavía.',
            mistakeDemos: {
              d4d5: '1. Qxd5? permite a las negras intercalar 1...Rxe1+ 2. Kh2 cxd5, perdiendo una torre entera.',
            },
          },
          {
            prompt: 'Paso 2: Ahora que el rey negro fue a h7, captura la dama en d5: tras 2...cxd5 sigues con una torre entera de ventaja.',
            wrongHint: 'Juega 2. Qxd5 para cambiar damas y conservar tu torre de ventaja.',
          },
        ],
      },
      'drill-1': {
        title: 'Jaque antes de capturar',
        subtitle: 'Tomar en c5 de inmediato permite mate del pasillo: intercala un jaque de torre',
        objectiveText: 'Juega la intermedia 1. Rxd8+! antes de ganar el alfil de c5.',
        failureHint:
          '¡1. Qxc5?? cae en 1...Rxd1+ 2. Ne1 Rxe1# mate! Intercala 1. Rxd8+! Qxd8 2. Qxc5 para ganar una pieza.',
        successText: '¡Cálculo fino! Eliminar la amenaza de pasillo con jaque ganó una pieza.',
      },
      'drill-2': {
        title: 'Golpe intermedio de alfil',
        subtitle: 'No cambies automáticamente en d4: intercala 1. Bxf7+! para ganar la dama',
        objectiveText: 'Intercala 1. Bxf7+! antes de capturar la dama en d4.',
        failureHint:
          '1. Qxd4+? Kxd4 solo cambia damas y cede la victoria. Juega 1. Bxf7+! Kd6 (forzada) 2. Qxd4+ ganando la dama.',
        successText: '¡Brillante Zwischenzug! El jaque en f7 convirtió un cambio igual en triunfo.',
      },
      'drill-3': {
        title: 'Contra-Zwischenzug con negras',
        subtitle: 'Cambiar damas en d3 pierde torre por 2. Rxe8+! — golpea f2 con jaque',
        objectiveText: 'Encuentra el jaque intermedio ganador 1...Qxf2+! y captura la torre de e1.',
        failureHint:
          '1...Qxd3?? pierde por el Zwischenzug blanco 2. Rxe8+ Bf8 3. cxd3. ¡Juega 1...Qxf2+! 2. Kh2 Rxe1!',
        successText: '¡Visión táctica magistral! Tu jaque intermedio refutó la trampa blanca.',
      },
    },
  },
};