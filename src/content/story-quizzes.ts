export interface StoryQuizOption {
  zh: string;
  emoji: string;
  isCorrect: boolean;
}

export interface StoryQuizDef {
  question: string;
  options: StoryQuizOption[];
}

/** 全部 23 本绘本终章趣味回顾小问答（100% 贴合剧情，无惩罚无扣分） */
export const STORY_QUIZZES: Record<string, StoryQuizDef> = {
  rabbit: {
    question: '小兔子在哪里找到妈妈呀？',
    options: [
      { zh: '菜园里', emoji: '🥕', isCorrect: true },
      { zh: '大海边', emoji: '🌊', isCorrect: false },
      { zh: '云朵上', emoji: '☁️', isCorrect: false },
    ],
  },
  'duck-swim': {
    question: '小鸭子勇敢下水学会了什么？',
    options: [
      { zh: '游泳啦', emoji: '🦆', isCorrect: true },
      { zh: '开汽车', emoji: '🚗', isCorrect: false },
      { zh: '爬大树', emoji: '🌳', isCorrect: false },
    ],
  },
  'hedgehog-fruit': {
    question: '小刺猬怎么把大苹果背回家的？',
    options: [
      { zh: '打了个滚', emoji: '🍎', isCorrect: true },
      { zh: '飞上天去', emoji: '✈️', isCorrect: false },
      { zh: '用勺子挖', emoji: '🥄', isCorrect: false },
    ],
  },
  'bear-honey': {
    question: '小熊和谁一起分享了甜蜂蜜？',
    options: [
      { zh: '小蜜蜂', emoji: '🐝', isCorrect: true },
      { zh: '小鳄鱼', emoji: '🐊', isCorrect: false },
      { zh: '小乌龟', emoji: '🐢', isCorrect: false },
    ],
  },
  'firefly-friend': {
    question: '萤火虫身上挂着什么找朋友呀？',
    options: [
      { zh: '小灯笼', emoji: '✨', isCorrect: true },
      { zh: '下雨伞', emoji: '☂️', isCorrect: false },
      { zh: '小枕头', emoji: '🛏️', isCorrect: false },
    ],
  },
  'snail-slow': {
    question: '下雨时小蜗牛躲在哪里呀？',
    options: [
      { zh: '小壳壳里', emoji: '🐌', isCorrect: true },
      { zh: '汽车里', emoji: '🚗', isCorrect: false },
      { zh: '书包里', emoji: '🎒', isCorrect: false },
    ],
  },
  'moon-night': {
    question: '天黑以后月亮对大家说了什么？',
    options: [
      { zh: '晚安', emoji: '🌙', isCorrect: true },
      { zh: '早上好', emoji: '☀️', isCorrect: false },
      { zh: '吃饭啦', emoji: '🍚', isCorrect: false },
    ],
  },
  'bird-fly': {
    question: '小鸟拍拍什么学会飞起来啦？',
    options: [
      { zh: '小翅膀', emoji: '🐦', isCorrect: true },
      { zh: '长耳朵', emoji: '🐰', isCorrect: false },
      { zh: '大尾巴', emoji: '🐱', isCorrect: false },
    ],
  },
  'goldfish-bubble': {
    question: '小金鱼水里吐出圆圆的什么？',
    options: [
      { zh: '小泡泡', emoji: '🫧', isCorrect: true },
      { zh: '红苹果', emoji: '🍎', isCorrect: false },
      { zh: '小积木', emoji: '🧱', isCorrect: false },
    ],
  },
  'ant-bean': {
    question: '小蚂蚁最后怎么把大豆豆搬回家？',
    options: [
      { zh: '大家一起搬', emoji: '🐜', isCorrect: true },
      { zh: '丢在原地了', emoji: '🍂', isCorrect: false },
      { zh: '坐火车搬', emoji: '🚂', isCorrect: false },
    ],
  },
  'raindrop-trip': {
    question: '小雨点最后钻进土里帮谁长大？',
    options: [
      { zh: '小花朵', emoji: '🌸', isCorrect: true },
      { zh: '小汽车', emoji: '🚗', isCorrect: false },
      { zh: '电风扇', emoji: '🌀', isCorrect: false },
    ],
  },
  'snowflake-dance': {
    question: '小雪花是什么季节飘下来的呀？',
    options: [
      { zh: '冬天', emoji: '❄️', isCorrect: true },
      { zh: '夏天', emoji: '🌞', isCorrect: false },
      { zh: '春天', emoji: '🌱', isCorrect: false },
    ],
  },
  'seed-sprout': {
    question: '小种子在温暖阳光下长成了什么？',
    options: [
      { zh: '美丽的花', emoji: '🌷', isCorrect: true },
      { zh: '大石头', emoji: '🪨', isCorrect: false },
      { zh: '小皮球', emoji: '⚽', isCorrect: false },
    ],
  },
  'car-yield': {
    question: '小汽车在马路上耐心让谁先过呀？',
    options: [
      { zh: '小鸭子', emoji: '🦆', isCorrect: true },
      { zh: '大狮子', emoji: '🦁', isCorrect: false },
      { zh: '大鲸鱼', emoji: '🐳', isCorrect: false },
    ],
  },
  'balloon-fly': {
    question: '手一松，红气球飞到哪里去了？',
    options: [
      { zh: '高高天空', emoji: '🎈', isCorrect: true },
      { zh: '水池子里', emoji: '💧', isCorrect: false },
      { zh: '大冰箱里', emoji: '🧊', isCorrect: false },
    ],
  },
  'star-wink': {
    question: '谁飘走以后，小星星又亮出来啦？',
    options: [
      { zh: '白云朵', emoji: '☁️', isCorrect: true },
      { zh: '大西瓜', emoji: '🍉', isCorrect: false },
      { zh: '小火车', emoji: '🚂', isCorrect: false },
    ],
  },
  'cat-tail': {
    question: '小猫转圈圈一直追的是谁的尾巴？',
    options: [
      { zh: '它自己的', emoji: '🐱', isCorrect: true },
      { zh: '小狗的', emoji: '🐶', isCorrect: false },
      { zh: '大象的', emoji: '🐘', isCorrect: false },
    ],
  },
  'story-eyes': {
    question: '怎样看书才能好好保护小眼睛？',
    options: [
      { zh: '坐直望远方', emoji: '🌳', isCorrect: true },
      { zh: '趴着贴很近', emoji: '😵‍💫', isCorrect: false },
      { zh: '关灯一直看', emoji: '🌑', isCorrect: false },
    ],
  },
  'story-tidy': {
    question: '玩完积木和小熊，要送它们回哪里？',
    options: [
      { zh: '玩具框里', emoji: '🧺', isCorrect: true },
      { zh: '床上乱丢', emoji: '🛏️', isCorrect: false },
      { zh: '扔到门口', emoji: '🚪', isCorrect: false },
    ],
  },
  'story-shoes': {
    question: '穿好鞋子时，两只鞋尖要怎么样？',
    options: [
      { zh: '面对面亲亲', emoji: '👟', isCorrect: true },
      { zh: '背靠背吵架', emoji: '💢', isCorrect: false },
      { zh: '一只不穿', emoji: '🧦', isCorrect: false },
    ],
  },
  'story-eat': {
    question: '小猪吃了胡萝卜和青菜变成怎样啦？',
    options: [
      { zh: '力气满满', emoji: '💪', isCorrect: true },
      { zh: '还是饿饿的', emoji: '😿', isCorrect: false },
      { zh: '困得想睡', emoji: '😴', isCorrect: false },
    ],
  },
  'story-traffic': {
    question: '红灯亮起时，过马路应该怎么做？',
    options: [
      { zh: '停下等一等', emoji: '🚦', isCorrect: true },
      { zh: '快跑冲过去', emoji: '🏃', isCorrect: false },
      { zh: '自己松开手', emoji: '✋', isCorrect: false },
    ],
  },
  'story-brush': {
    question: '睡前吃过甜点后，小鳄鱼做了什么？',
    options: [
      { zh: '认真刷刷牙', emoji: '🪥', isCorrect: true },
      { zh: '直接去睡觉', emoji: '🛏️', isCorrect: false },
      { zh: '又吃糖果', emoji: '🍬', isCorrect: false },
    ],
  },
};
