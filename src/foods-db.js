// Database alimenti generici.
// Valori medi per 100 g (o 100 ml per i liquidi), indicativi:
// fonti di riferimento tabelle CREA / USDA ed etichette tipiche.
// Formato: [nome, kcal, proteine, grassi, carboidrati, { unità: grammi }, sinonimi]
// I carboidrati sono "disponibili" (come nelle etichette europee).

export const BASE_FOODS = [
  // ---- Condimenti e grassi ----
  ["Olio extravergine d'oliva", 899, 0, 99.9, 0, { "cucchiaio": 10, "cucchiaino": 5 }, "olio evo extra vergine oliva"],
  ["Olio di semi di girasole", 899, 0, 99.9, 0, { "cucchiaio": 10, "cucchiaino": 5 }, "olio semi"],
  ["Burro", 758, 0.8, 83.4, 1.1, { "noce": 10, "cucchiaino": 5 }, ""],
  ["Maionese", 690, 1.1, 75, 1.5, { "cucchiaio": 15, "cucchiaino": 5 }, "maionese"],
  ["Ketchup", 100, 1.2, 0.2, 24, { "cucchiaio": 15 }, "salsa pomodoro"],
  ["Aceto balsamico", 88, 0.5, 0, 17, { "cucchiaio": 15, "cucchiaino": 5 }, "aceto"],
  ["Pesto alla genovese", 450, 5, 45, 5, { "cucchiaio": 15 }, "pesto basilico sugo"],
  ["Zucchero", 392, 0, 0, 98, { "cucchiaino": 5, "bustina": 5, "cucchiaio": 12 }, "zucchero bianco saccarosio"],
  ["Miele", 304, 0.6, 0, 80.3, { "cucchiaino": 7, "cucchiaio": 20 }, ""],
  ["Marmellata / confettura", 222, 0.5, 0, 58, { "cucchiaino": 10, "cucchiaio": 20 }, "confettura marmellata"],
  ["Crema spalmabile cacao e nocciole", 539, 6.3, 30.9, 57.5, { "cucchiaino": 10, "cucchiaio": 20 }, "nutella crema nocciole"],
  ["Burro di arachidi", 610, 25, 50, 12, { "cucchiaio": 16, "cucchiaino": 8 }, "peanut butter crema arachidi"],

  // ---- Cereali, pane, pasta ----
  ["Pasta di semola (cruda)", 355, 12.5, 1.5, 71, { "porzione": 80 }, "spaghetti penne fusilli rigatoni maccheroni pasta secca"],
  ["Pasta di semola (cotta)", 160, 5.6, 0.7, 32, { "porzione": 180 }, "spaghetti penne fusilli pasta cotta"],
  ["Pasta integrale (cruda)", 350, 13, 2.5, 64, { "porzione": 80 }, "pasta integrale"],
  ["Pasta all'uovo (cruda)", 380, 14, 4.4, 68, { "porzione": 80 }, "tagliatelle fettuccine pappardelle"],
  ["Riso bianco (crudo)", 350, 7, 0.6, 78, { "porzione": 80, "cucchiaio": 15 }, "riso carnaroli arborio"],
  ["Riso basmati (crudo)", 350, 8, 0.8, 77, { "porzione": 80 }, "riso basmati"],
  ["Riso integrale (crudo)", 352, 7.5, 2.7, 73, { "porzione": 80 }, "riso integrale"],
  ["Riso bianco (cotto)", 130, 2.7, 0.3, 28, { "porzione": 180 }, "riso cotto"],
  ["Couscous (crudo)", 360, 12.5, 1.5, 72, { "porzione": 80 }, "cous cous"],
  ["Farro (crudo)", 340, 15, 2.5, 67, { "porzione": 80 }, ""],
  ["Quinoa (cruda)", 368, 14, 6, 64, { "porzione": 80 }, ""],
  ["Gnocchi di patate", 150, 3.6, 0.3, 33, { "porzione": 200 }, "gnocchi"],
  ["Farina 00", 340, 11, 1, 70, { "cucchiaio": 10 }, "farina frumento grano"],
  ["Farina di mais per polenta", 360, 8.5, 2.5, 75, { "porzione": 70 }, "polenta"],
  ["Pane comune", 270, 8.5, 1, 56, { "fetta": 30, "rosetta / panino": 50 }, "pane bianco pagnotta panino"],
  ["Pane integrale", 245, 8, 1.5, 47, { "fetta": 30 }, "pane integrale"],
  ["Pane in cassetta", 270, 8.5, 4.4, 47, { "fetta": 25 }, "pancarrè bauletto tramezzino"],
  ["Piadina", 310, 8, 10, 48, { "piadina": 110 }, "piadina romagnola"],
  ["Fette biscottate", 408, 11.3, 6, 74, { "fetta": 9 }, "fette biscottate"],
  ["Cracker", 433, 10, 11, 71, { "pacchetto": 25 }, "crackers"],
  ["Grissini", 420, 12, 10, 69, { "grissino": 6 }, ""],
  ["Fiocchi d'avena", 370, 13.5, 7, 59, { "porzione": 40, "cucchiaio": 10 }, "avena porridge oats"],
  ["Corn flakes", 378, 7, 0.9, 84, { "porzione": 30 }, "cereali colazione cornflakes"],
  ["Muesli", 370, 9, 6, 65, { "porzione": 40 }, "cereali colazione"],
  ["Biscotti frollini", 460, 7, 18, 68, { "biscotto": 9 }, "biscotti colazione"],
  ["Cornetto / brioche", 410, 7.5, 21, 48, { "cornetto": 55 }, "croissant brioche"],
  ["Pizza margherita", 260, 11, 8.5, 36, { "pizza intera": 400, "trancio": 120 }, "pizza"],

  // ---- Tuberi ----
  ["Patate (crude)", 80, 2, 0.1, 17.5, { "patata media": 170 }, "patata"],
  ["Patate dolci (crude)", 86, 1.6, 0.1, 17, { "patata media": 150 }, "batata"],
  ["Patatine fritte", 312, 3.4, 15, 41, { "porzione media": 110 }, "patatine fritte fast food"],
  ["Patatine in busta", 536, 6, 33, 50, { "busta piccola": 25 }, "chips patatine"],

  // ---- Carne e salumi ----
  ["Petto di pollo (crudo)", 100, 23.3, 0.8, 0, { "porzione": 150 }, "pollo"],
  ["Petto di tacchino (crudo)", 107, 24, 1.2, 0, { "porzione": 150 }, "tacchino"],
  ["Manzo magro (crudo)", 110, 21, 2.6, 0, { "porzione": 150 }, "bovino fesa carne rossa"],
  ["Macinato di manzo (crudo)", 176, 20, 10, 0, { "porzione": 150 }, "carne macinata bovino hamburger"],
  ["Lonza di maiale (cruda)", 140, 21, 6, 0, { "porzione": 150 }, "maiale"],
  ["Prosciutto crudo", 250, 27, 16, 0, { "fetta": 12 }, "crudo parma san daniele"],
  ["Prosciutto cotto", 180, 19, 11, 1, { "fetta": 25 }, "cotto"],
  ["Bresaola", 151, 32, 2.6, 0, { "fetta": 10 }, ""],
  ["Salame", 400, 25, 33, 1, { "fetta": 8 }, "salame milano"],
  ["Mortadella", 290, 15, 25, 0, { "fetta": 15 }, ""],
  ["Wurstel", 270, 13, 23, 2, { "wurstel": 50 }, "würstel frankfurter"],

  // ---- Pesce ----
  ["Tonno sott'olio (sgocciolato)", 192, 25.2, 10.1, 0, { "scatoletta 80 g (sgocciolata)": 52, "scatoletta 160 g (sgocciolata)": 104 }, "tonno scatola scatoletta olio"],
  ["Tonno al naturale (sgocciolato)", 105, 24, 1, 0, { "scatoletta 80 g (sgocciolata)": 56 }, "tonno scatola scatoletta naturale"],
  ["Salmone fresco", 190, 20, 12.5, 0, { "porzione": 150 }, "salmone"],
  ["Salmone affumicato", 147, 25.4, 4.5, 0, { "confezione": 100, "fetta": 15 }, "salmone"],
  ["Merluzzo / nasello", 71, 17, 0.3, 0, { "porzione": 150 }, "merluzzo nasello pesce bianco"],
  ["Gamberi", 71, 14, 0.6, 2.9, { "porzione": 150 }, "gamberetti mazzancolle"],

  // ---- Uova ----
  ["Uovo intero", 128, 12.4, 8.7, 0.5, { "uovo medio": 50, "uovo grande": 60 }, "uova"],
  ["Albume d'uovo", 43, 10.7, 0, 0.8, { "albume": 33 }, "albumi chiara"],

  // ---- Legumi e alternative ----
  ["Ceci in scatola (sgocciolati)", 120, 7, 2.4, 15, { "barattolo (sgocciolato)": 240 }, "ceci"],
  ["Fagioli borlotti in scatola (sgocciolati)", 95, 6.5, 0.5, 14, { "barattolo (sgocciolato)": 240 }, "fagioli"],
  ["Lenticchie in scatola (sgocciolate)", 92, 7, 0.5, 13, { "barattolo (sgocciolato)": 240 }, "lenticchie"],
  ["Lenticchie secche", 325, 24, 1.5, 48, { "porzione": 50 }, "lenticchie"],
  ["Ceci secchi", 335, 21, 6, 47, { "porzione": 50 }, "ceci"],
  ["Piselli surgelati", 70, 5.5, 0.4, 8, { "porzione": 150 }, "piselli"],
  ["Tofu", 125, 13, 7.5, 1.5, { "porzione": 100 }, "soia"],

  // ---- Latte e derivati ----
  ["Latte intero", 64, 3.3, 3.6, 4.9, { "ml": 1, "bicchiere": 200, "tazza": 250 }, "latte"],
  ["Latte parzialmente scremato", 46, 3.5, 1.6, 5, { "ml": 1, "bicchiere": 200, "tazza": 250 }, "latte ps"],
  ["Latte scremato", 35, 3.5, 0.2, 5, { "ml": 1, "bicchiere": 200, "tazza": 250 }, "latte"],
  ["Bevanda di soia", 40, 3.3, 1.9, 2.5, { "ml": 1, "bicchiere": 200 }, "latte soia"],
  ["Yogurt bianco intero", 66, 3.8, 3.9, 4.3, { "vasetto": 125 }, "yogurt"],
  ["Yogurt greco 0%", 57, 10, 0.2, 3.8, { "vasetto": 170 }, "yogurt greco magro"],
  ["Yogurt greco intero", 93, 9, 5, 3, { "vasetto": 170 }, "yogurt greco"],
  ["Skyr", 63, 11, 0.2, 4, { "vasetto": 150 }, "yogurt skyr"],
  ["Mozzarella", 253, 18.7, 19.5, 0.7, { "mozzarella": 125 }, "fiordilatte mozzarella"],
  ["Mozzarella light", 160, 20, 8, 1.5, { "mozzarella": 125 }, "mozzarella"],
  ["Ricotta vaccina", 146, 8.8, 10.9, 3.5, { "cucchiaio": 30 }, "ricotta"],
  ["Parmigiano Reggiano", 392, 33, 28, 0, { "cucchiaio grattugiato": 6, "porzione": 30 }, "parmigiano formaggio grattugiato"],
  ["Grana Padano", 398, 33, 29, 0, { "cucchiaio grattugiato": 6, "porzione": 30 }, "grana formaggio grattugiato"],
  ["Fiocchi di latte", 100, 11, 4.5, 3, { "vasetto": 175 }, "fiocchi latte cottage"],
  ["Formaggio spalmabile", 225, 5.4, 21.5, 3.2, { "cucchiaio": 15 }, "philadelphia spalmabile"],
  ["Stracchino", 300, 18.5, 25, 0, { "porzione": 100 }, "crescenza"],
  ["Sottilette", 270, 13, 21, 6, { "fetta": 20 }, "formaggio fette"],

  // ---- Frutta ----
  ["Mela", 52, 0.3, 0.2, 13.8, { "mela media": 160 }, "mele"],
  ["Banana", 89, 1.1, 0.3, 22.8, { "banana media": 120 }, "banane"],
  ["Arancia", 47, 0.9, 0.1, 11.8, { "arancia media": 150 }, "arance"],
  ["Mandarino", 53, 0.8, 0.3, 13.3, { "mandarino": 70 }, "clementina mandarini"],
  ["Pera", 57, 0.4, 0.1, 15.2, { "pera media": 170 }, "pere"],
  ["Kiwi", 61, 1.1, 0.5, 14.7, { "kiwi": 75 }, ""],
  ["Pesca", 39, 0.9, 0.3, 9.5, { "pesca media": 150 }, "pesche"],
  ["Fragole", 32, 0.7, 0.3, 7.7, { "porzione": 150 }, "fragola"],
  ["Uva", 69, 0.7, 0.2, 18, { "grappolo piccolo": 150 }, ""],
  ["Mirtilli", 57, 0.7, 0.3, 14.5, { "vaschetta": 125 }, ""],
  ["Ananas", 50, 0.5, 0.1, 13.1, { "fetta": 100 }, ""],
  ["Anguria", 30, 0.6, 0.2, 7.6, { "fetta": 300 }, "cocomero"],
  ["Melone", 34, 0.8, 0.2, 8.2, { "fetta": 200 }, ""],
  ["Avocado", 160, 2, 14.7, 1.9, { "avocado (polpa)": 150 }, ""],
  ["Datteri secchi", 282, 2.5, 0.4, 75, { "dattero": 8 }, "dattero"],

  // ---- Frutta secca e cioccolato ----
  ["Mandorle", 600, 22, 52, 5, { "manciata": 30, "mandorla": 1.2 }, "frutta secca"],
  ["Noci", 670, 15, 65, 4, { "manciata": 30, "noce (sgusciata)": 5 }, "frutta secca gherigli"],
  ["Arachidi tostate", 600, 26, 49, 9, { "manciata": 30 }, "noccioline frutta secca"],
  ["Cioccolato fondente 70%", 580, 9, 42, 33, { "quadretto": 8 }, "cioccolata fondente"],

  // ---- Verdure ----
  ["Pomodori", 18, 0.9, 0.2, 3.9, { "pomodoro medio": 120 }, "pomodoro pomodorini"],
  ["Passata di pomodoro", 32, 1.4, 0.2, 5, { "cucchiaio": 15, "porzione": 100 }, "sugo pomodoro salsa"],
  ["Pomodori pelati / polpa", 22, 1.2, 0.2, 3.5, { "barattolo": 400 }, "pelati polpa pomodoro"],
  ["Insalata / lattuga", 15, 1.4, 0.2, 2.2, { "porzione": 80, "busta": 125 }, "insalata lattuga iceberg"],
  ["Rucola", 25, 2.6, 0.7, 2, { "manciata": 20 }, ""],
  ["Spinaci", 23, 2.9, 0.4, 1.4, { "porzione": 200 }, ""],
  ["Zucchine", 17, 1.2, 0.3, 2.1, { "zucchina media": 200 }, "zucchina"],
  ["Melanzane", 25, 1, 0.2, 2.9, { "melanzana media": 300 }, "melanzana"],
  ["Peperoni", 28, 1, 0.3, 5, { "peperone medio": 170 }, "peperone"],
  ["Carote", 41, 0.9, 0.2, 7.6, { "carota media": 80 }, "carota"],
  ["Cipolla", 40, 1.1, 0.1, 7.6, { "cipolla media": 110 }, "cipolle"],
  ["Broccoli", 34, 2.8, 0.4, 4, { "porzione": 200 }, "broccolo"],
  ["Cavolfiore", 25, 1.9, 0.3, 3, { "porzione": 200 }, ""],
  ["Funghi champignon", 22, 3.1, 0.3, 0.5, { "porzione": 150 }, "funghi"],
  ["Fagiolini", 31, 1.8, 0.2, 4.3, { "porzione": 150 }, ""],
  ["Mais in scatola (sgocciolato)", 85, 3, 1.3, 14, { "scatoletta": 140 }, "mais granturco"],
  ["Cetriolo", 15, 0.7, 0.1, 3, { "cetriolo": 200 }, "cetrioli"],
  ["Olive verdi", 145, 1, 15, 0.5, { "oliva": 4 }, "olive"],

  // ---- Bevande ----
  ["Coca-Cola", 42, 0, 0, 10.6, { "ml": 1, "lattina (33 cl)": 330 }, "cola bibita"],
  ["Coca-Cola Zero", 0.2, 0, 0, 0, { "ml": 1, "lattina (33 cl)": 330 }, "cola zero bibita"],
  ["Succo d'arancia", 45, 0.7, 0.2, 10.4, { "ml": 1, "bicchiere": 200 }, "spremuta succo"],
  ["Birra", 43, 0.5, 0, 3.6, { "ml": 1, "bottiglia (33 cl)": 330, "media (40 cl)": 400 }, "birra"],
  ["Vino rosso", 85, 0.1, 0, 2.6, { "ml": 1, "bicchiere": 125 }, "vino"],
  ["Vino bianco", 82, 0.1, 0, 2.6, { "ml": 1, "bicchiere": 125 }, "vino"],
  ["Caffè espresso", 2, 0.1, 0, 0.3, { "tazzina": 30 }, "caffe"],
  ["Cappuccino", 40, 2, 2.2, 3, { "tazza": 160 }, "cappuccio"],

  // ---- Varie ----
  ["Proteine in polvere (whey)", 380, 78, 6, 6, { "misurino": 30 }, "whey proteine polvere integratore"],
  ["Barretta proteica", 360, 33, 12, 30, { "barretta": 55 }, "barretta proteine"],
  ["Gelato alla crema", 200, 4, 10, 25, { "pallina": 50 }, "gelato"],
];
