/**
 * 批量生成识物卡（词库 → cards-auto.json）。
 *
 * 与手写的 cards.json 分开存：
 *   手写的是"精修版"（有短句、有亲子锦囊、有故事）；
 *   这里生成的是"词库版"（中英 + 拼音 + emoji + 场景 + 丰富短句 + 亲子锦囊 + 出图提示词）。
 * 运行时两份合并，手写优先（同 id 时后写的覆盖，所以 auto 放前面）。
 *
 * 用法：node tools/gen-cards.mjs
 */
import fs from 'node:fs';
import { pinyin as toPinyin } from 'pinyin-pro';

const WL = JSON.parse(fs.readFileSync('tools/wordlist.json', 'utf8')).words;
const EXISTING = JSON.parse(fs.readFileSync('src/content/cards.json', 'utf8'));
const taken = new Set(EXISTING.map((c) => c.id));

const PALETTE = {
  fruits: 'var(--pa-pal-warm)',
  vegetables: 'var(--pa-pal-mint)',
  animals: 'var(--pa-pal-sand)',
  food: 'var(--pa-pal-cream)',
  kitchen: 'var(--pa-pal-warm)',
  daily: 'var(--pa-pal-stone)',
  furniture: 'var(--pa-pal-sand)',
  bath: 'var(--pa-pal-sky)',
  appliance: 'var(--pa-pal-sky)',
  tech_study: 'var(--pa-pal-lilac)',
  vehicle: 'var(--pa-pal-sky)',
  toys: 'var(--pa-pal-rose)',
  body: 'var(--pa-pal-rose)',
  emotion: 'var(--pa-pal-cream)',
  nature: 'var(--pa-pal-mint)',
  clothing: 'var(--pa-pal-lilac)',
  roles: 'var(--pa-pal-cream)',
  plants: 'var(--pa-pal-mint)',
  places: 'var(--pa-pal-stone)',
};

const SECTION_SCENE = {
  fruits: 'kitchen',
  vegetables: 'kitchen',
  food: 'kitchen',
  kitchen: 'kitchen',
  daily: 'living',
  furniture: 'bedroom',
  bath: 'bath',
  appliance: 'living',
  tech_study: 'study',
  toys: 'bedroom',
  clothing: 'bedroom',
  body: 'living',
  emotion: 'living',
  animals: 'outdoor',
  vehicle: 'outdoor',
  nature: 'outdoor',
  roles: 'outdoor',
  plants: 'outdoor',
  places: 'outdoor',
};

const ITEM_SCENE_OVERRIDE = {
  bed: 'bedroom',
  pillow: 'bedroom',
  quilt: 'bedroom',
  blanket: 'bedroom',
  wardrobe: 'bedroom',
  pajamas: 'bedroom',
  lamp: 'bedroom',
  toothbrush: 'bath',
  towel: 'bath',
  mirror: 'bath',
  soap: 'bath',
  'washing-machine': 'bath',
  'hair-dryer': 'bath',
  bowl: 'kitchen',
  spoon: 'kitchen',
  cup: 'kitchen',
  refrigerator: 'kitchen',
  'rice-cooker': 'kitchen',
  computer: 'study',
  desk: 'study',
  bookshelf: 'study',
  phone: 'study',
  umbrella: 'outdoor',
  key: 'living',
};

const SECTION_FACT = {
  fruits: (zh) => `${zh}里有好多维生素，天天吃水果身体棒！`,
  vegetables: (zh) => `${zh}是健康的蔬菜，常吃能长高高哦。`,
  animals: (zh) => `${zh}是大自然里的好伙伴，我们要爱护小动物。`,
  food: (zh) => `吃${zh}前要记得先洗干净小手哦！`,
  kitchen: (zh) => `${zh}常在厨房和餐桌上帮忙，用完要放回原位。`,
  daily: (zh) => `${zh}每天都在家里陪着我们生活。`,
  furniture: (zh) => `${zh}让我们的家变得舒服又整洁。`,
  bath: (zh) => `用${zh}让自己干干净净，讲卫生真棒！`,
  appliance: (zh) => `${zh}插电才能工作，小朋友千万不要自己摸插头哦。`,
  tech_study: (zh) => `爸爸妈妈常常用${zh}工作和学习，用完眼睛要休息一下。`,
  vehicle: (zh) => `看见${zh}走在马路上，我们要走斑马线、牵好大人的手。`,
  toys: (zh) => `${zh}很好玩，玩完记得自己收进玩具箱哦！`,
  body: (zh) => `${zh}是我们身体的一部分，要好好保护它。`,
  emotion: (zh) => `认识${zh}的感觉，勇敢大声地说出来！`,
  nature: (zh) => `${zh}是大自然里最神奇的礼物。`,
  clothing: (zh) => `出门或睡觉要根据冷暖穿好${zh}。`,
  roles: (zh) => `${zh}每天辛勤工作，让我们的生活更方便！`,
  plants: (zh) => `${zh}需要阳光和水才能慢慢长大。`,
  places: (zh) => `不同的地方有不同的规则，在${zh}也要讲文明哦。`,
};

const SECTION_PROMPT = {
  fruits: (zh) => `找找家里现在有没有${zh}？它是什么颜色的？`,
  vegetables: (zh) => `晚上吃饭时，盘子里找找有没有${zh}？`,
  kitchen: (zh) => `去厨房或餐桌指一指，真的${zh}在哪里呀？`,
  daily: (zh) => `环顾房间，看看家里有几个${zh}？`,
  furniture: (zh) => `摸一摸家里的${zh}，它是软软的还是硬硬的？`,
  bath: (zh) => `每天什么时候会用到${zh}呀？`,
  appliance: (zh) => `指一指家里的${zh}在哪儿？提醒宝宝不能碰电源哦。`,
  tech_study: (zh) => `去爸爸妈妈的桌子看一看，找找真的${zh}在哪里？`,
  vehicle: (zh) => `下次出门在马路上，一起数数能看到几辆${zh}！`,
  clothing: (zh) => `去衣柜或鞋柜找一找，你的${zh}是什么颜色的？`,
  emotion: (zh) => `做个表情演一演“${zh}”，什么时候会觉得这样呢？`,
  toys: (zh) => `数一数你的房间里有几个${zh}，玩完一起收好吧！`,
  body: (zh) => `用小手指一指自己的${zh}在哪里！`,
};

const SUBJECT = {
  cherry: 'three shiny red cherries with green stems, connected by one stem',
  kiwi: 'a kiwi fruit cut in half, showing bright green flesh and tiny black seeds',
  cabbage: 'a round green cabbage with tightly layered leaves',
  potato: 'a single oval brown potato with a few eyes',
  chili: 'a single bright red chili pepper with a green stem',
  pea: 'a green pea pod opened to show round green peas inside',
  lettuce: 'a head of fresh green lettuce with ruffled leaves',
  melon: 'a striped green cantaloupe melon, whole',
  coconut: 'a whole brown coconut with a straw',
  hat: 'a straw sun hat with a pink ribbon, no person, isolated',
  coat: 'a small blue children winter coat on a hanger, no person',
  dress: 'a pink children dress on a hanger, no person',
  scarf: 'a knitted woollen scarf on a wooden hook, no person, isolated',
  glasses: 'a pair of round eyeglasses, no person',
  milk: 'a glass of milk with a straw, no face, no character',
  bun: 'two steamed buns on a bamboo steamer, no face, no character',
  bread: 'a loaf of bread with a sliced end, no face, no character',
  candy: 'a colourful wrapped candy, no face, no character',
  honey: 'a honey jar with a wooden dipper and a bee, no face, no character',
  driver: 'a smiling bus driver in uniform sitting in a bus with a steering wheel, simple storybook',
  painter: 'a smiling painter holding a palette and a brush, standing at an easel, simple storybook',
  teacher: 'a smiling teacher standing in front of a blackboard with a book, simple storybook',
  farmer: 'a smiling farmer in a straw hat holding a basket of vegetables, simple storybook',
  school: 'a red brick school building with a clock above the door, a bell tower and a yellow school bus parked in front, no people, no text',
  library: 'a small library building with big windows and books visible inside, no people',
  station: 'a small train station platform with a roof and a bench, no people',
  zoo: 'a zoo entrance gate with a wooden sign and a fence, no people',
  seed: 'a few small brown seeds with one tiny green sprout, close up',
  beach: 'a sandy beach with gentle waves, a seashell and a starfish, simple illustration',
  mountain: 'a tall blue-grey mountain with snow on top and green foothills, simple illustration',
  forest: 'a group of tall green pine trees, simple illustration',
  sky: 'a clear blue sky with two small clouds, simple illustration',
  grass: 'a patch of green grass with a few small white flowers, simple illustration',
  broom: 'a straw broom leaning against a wall, no person',
  phone: 'a cute mobile phone with a rounded body and a small camera dot, blank pale blue screen, no text, no letters',
  computer: 'a desktop computer with a wide monitor, a keyboard and a mouse on a small wooden desk, blank pale screen, no text, no letters',
  hospital: 'a small hospital building with a big red cross sign on the wall and a white ambulance parked at the entrance, no people, no text',
  home: 'a cosy little house with a red pitched roof, a round window and a chimney, no text',
  supermarket: 'a small corner shop front with a striped awning, baskets of fruit outside and a shopping cart, no text, no letters',
  balloon: 'a colourful striped hot air balloon floating in the sky with a small wicker basket hanging below it, no text',
  ball: 'a bright rubber play ball with red yellow and blue stripes, no face',
  stone: 'a little pile of smooth pebbles stacked together, grey and brown, simple illustration, no face',
  dumpling: 'three crescent-shaped dumplings with pleated edges on a small white plate, no face, no text',
  chocolate: 'a bar of milk chocolate in a partly opened brown wrapper, one square broken off beside it, no face, no text',
  fire: 'a small campfire with orange flames and logs, on a paper background',
  rain: 'rain drops falling from a small grey cloud, simple illustration',
  snow: 'a snowflake pattern with small white snowflakes falling, simple illustration',
  wind: 'curved swirls of wind blowing autumn leaves, simple illustration, no person',
  lightning: 'a bright yellow lightning bolt in a dark cloud, simple illustration',
  rainbow: 'a seven colour rainbow arching over a small green hill, simple illustration',
  sea: 'blue ocean waves meeting a sandy beach with a small sailboat far away, simple illustration',
  cloud: 'two fluffy white clouds in a blue sky, simple illustration',
  star: 'five yellow five-pointed stars in the night sky, simple illustration',
  moon: 'a round yellow full moon in the night sky with a few stars, simple illustration',
  sun: 'a round warm yellow sun with soft rays in a pale blue sky, simple illustration',
};

const NO_CUTOUT = new Set([
  'mountain',
  'beach',
  'sea',
  'sun',
  'moon',
  'star',
  'cloud',
  'rain',
  'snow',
  'wind',
  'lightning',
  'rainbow',
  'stone',
  'fire',
]);

function slug(en) {
  return en
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function pinyin(zh) {
  return toPinyin(zh, { toneType: 'symbol', type: 'array' }).join(' ');
}

function sentenceZh(section, zh) {
  switch (section) {
    case 'kitchen':
      return `厨房里有${zh}。`;
    case 'furniture':
      return `房间里的${zh}。`;
    case 'bath':
      return `卫生间里的${zh}。`;
    case 'tech_study':
      return `桌上放着${zh}。`;
    case 'clothing':
      return `穿上漂亮的${zh}。`;
    case 'food':
      return `香喷喷的${zh}。`;
    case 'emotion':
      return `我现在觉得${zh}。`;
    default:
      return `这是${zh}。`;
  }
}

const out = [];
const seen = new Set();

for (const [section, list] of Object.entries(WL)) {
  for (const [zh, en, emoji] of list) {
    let id = slug(en);
    if (!id) continue;
    if (taken.has(id) || seen.has(id)) {
      id = `${id}-${section}`;
    }
    if (taken.has(id) || seen.has(id)) continue;
    seen.add(id);

    const scene = ITEM_SCENE_OVERRIDE[id] ?? SECTION_SCENE[section] ?? 'living';
    const explain = SECTION_FACT[section]?.(zh) ?? `${zh}是我们常见的东西。`;
    const prompt = SECTION_PROMPT[section]?.(zh) ?? `在家里或出门找一找，有没有看到${zh}？`;
    const zhSent = sentenceZh(section, zh);

    out.push({
      id,
      lane: 'look',
      type: 'object',
      section,
      scene,
      zh,
      en,
      pinyin: pinyin(zh),
      emoji,
      palette: PALETTE[section] ?? 'var(--pa-card)',
      sound: 'pop',
      parentGuide: {
        explain,
        prompt,
      },
      art: {
        subject: SUBJECT[id] ?? `a single cute ${en}, plain background, no text`,
        ...(NO_CUTOUT.has(id) ? { cutout: false } : {}),
      },
      levels: {
        L1: {},
        L2: {
          sentence_zh: zhSent,
          sentence_en: `This is ${en}.`,
        },
        L3: {
          sentence_zh: zhSent,
          sentence_en: `Look at the ${en}.`,
          fact: explain,
        },
      },
    });
  }
}

fs.writeFileSync('src/content/cards-auto.json', JSON.stringify(out, null, 2) + '\n', 'utf8');
console.log(`生成 ${out.length} 张识物卡 → src/content/cards-auto.json`);
