require('http').createServer((req,res)=>res.end('bot ok')).listen(process.env.PORT||3000);
const pino = require('pino');
const { default: makeWASocket, useMultiFileAuthState, DisconnectReason } = require('@whiskeysockets/baileys');
const qrcode = require('qrcode-terminal');

const OWNER = '201009027904@s.whatsapp.net';
const sessions = {};

const CATS = [
  { name: '🍀 المحاشي والمقبلات', items: [
    ['محشى ورق عنب', 160, 'كيلو'], ['محشى كرنب', 140, 'كيلو'], ['محشى مشكل', 140, 'كيلو'],
    ['ممبار على التحمير', 290, 'كيلو'], ['سمبوسك جبنه طبيعي 12 قطعة', 85, 'علبة'],
    ['سمبوسك مشكل جبن 12 قطعة', 110, 'علبة'], ['سمبوسك لحمه 12 قطعة', 120, 'علبة'],
    ['سمبوسك فراخ وزيتون 12 قطعة', 110, 'علبة'], ['كبيبه 12 قطعة', 180, 'علبة']
  ]},
  { name: '🐓 الفراخ', items: [
    ['فراخ بانيه', 300, 'كيلو'], ['تشيكن استربس', 300, 'كيلو'], ['صدور متبله للشوى', 310, 'كيلو'],
    ['كفتة فراخ', 300, 'كيلو'], ['فرخه متبله وزن 2ك', 250, 'فرخة'], ['برجر فراخ', 310, 'كيلو']
  ]},
  { name: '🥩 اللحوم', items: [
    ['كفته رز', 330, 'كيلو'], ['بفتيك', 540, 'كيلو'], ['كفته سيخ', 510, 'كيلو'],
    ['بطاطس محشيه لحمه مفرومه', 280, 'كيلو'], ['برجر لحمه', 450, 'كيلو']
  ]},
  { name: '🍝 الصواني والطلبات الخاصة', items: [
    ['مكرونه بشاميل وسط', 400, 'صينية'], ['مكرونه بشاميل كبير', 530, 'صينية'],
    ['مسقعه بالبشاميل وسط', 350, 'صينية'], ['مسقعه بالبشاميل كبير', 450, 'صينية'],
    ['صينيه رقاق', 400, 'صينية'], ['حواوشي', 80, 'رغيف'], ['حواوشي كبير', 100, 'رغيف'],
    ['جلاش مشكل جبن', 300, 'صينية'], ['جلاش باللحمه المفرومه', 400, 'صينية'],
    ['جلاش جبنه بيضه وزيتون', 180, 'صينية'], ['فطير مشلتت بالزبده الفلاحي', 200, 'واحدة']
  ]}
];

const ALL = CATS.flatMap(c => c.items);
let n = 0;
const MENU = '🍀 منيو مطبخ الخير 🍀\nالأكل نىء جاهز للتسوية، والحجز قبلها بيوم 🛵\n' +
  CATS.map(c => `\n${c.name}\n` + c.items.map(it => `${++n}. ${it[0]} بـ ${it[1]}ج`).join('\n')).join('\n') +
  '\n\nاختار رقم الصنف اللي عاوزه 👇';

async function start() {
  const { state, saveCreds } = await useMultiFileAuthState('auth');
  const sock = makeWASocket({ auth: state, logger: pino({ level: 'silent' }) });
  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', ({ connection, qr, lastDisconnect }) => {
    if (qr) qrcode.generate(qr, { small: true });
    if (connection === 'open') console.log('بوت مطبخ الخير اشتغل ✅');
    if (connection === 'close' && lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut) start();
  });

  sock.ev.on('messages.upsert', async ({ messages }) => {
    const msg = messages[0];
    if (!msg.message || msg.key.fromMe) return;
    const from = msg.key.remoteJid;
    if (from.endsWith('@g.us') || from === 'status@broadcast') return;

    const text = (msg.message.conversation || msg.message.extendedTextMessage?.text || '').trim();
    if (!text) return;
    const send = (t) => sock.sendMessage(from, { text: t });
    const s = sessions[from] || (sessions[from] = { step: 'main', cart: [] });
    const name = msg.pushName || '';

    if (text === '0') { s.step = 'main'; s.cart = []; return send('اكتب **منيو** عشان تشوف كل حاجة 🍀'); }

    if (s.step === 'item') {
      const item = ALL[parseInt(text) - 1];
      if (!item) return send('اختار رقم صنف من المنيو 👆');
      s.item = item; s.step = 'qty';
      return send(`${item[0]} بـ ${item[1]}ج\nعاوز كام ${item[2]}؟ اكتب الرقم بس، مثال: 1 أو 2 أو 0.5`);
    }

    if (s.step === 'qty') {
      const qty = parseFloat(text.replace(',', '.'));
      if (!qty || qty <= 0) return send('اكتب الكمية برقم، مثال: 1 أو 2 أو 0.5');
      s.cart.push({ name: s.item[0], price: s.item[1], unit: s.item[2], qty });
      s.step = 'more';
      const list = s.cart.map(c => `- ${c.name} × ${c.qty} ${c.unit} = ${c.price * c.qty}ج`).join('\n');
      const total = s.cart.reduce((a, c) => a + c.price * c.qty, 0);
      return send(`اتضاف ✅\n${list}\nالإجمالي: ${total}ج\n\nتحب تضيف صنف تاني؟\n1. أيوه\n2. لا، أكمل الأوردر`);
    }

    if (s.step === 'more') {
      if (text === '1') { s.step = 'item'; return send(MENU); }
      if (text === '2') { s.step = 'name'; return send('تمام، اسمك ايه؟'); }
      return send('تحب تضيف صنف تاني؟\n1. أيوه\n2. لا، أكمل الأوردر');
    }

    if (s.step === 'name') {
      s.name = text; s.step = 'address';
      return send('وعنوانك بالتفصيل؟ المنطقة والشارع ورقم العمارة وعلامة مميزة\n\nالتوصيل بمندوب سكوتر وبيتحسب حسب المسافة وبيتدفع للمندوب 🛵');
    }
    if (s.step === 'address') { s.address = text; s.step = 'phone'; return send('ورقم موبايل للتواصل؟'); }
    if (s.step === 'phone') { s.phone = text; s.step = 'day'; return send('عاوز الاستلام يوم ايه؟ الحجز قبلها بيوم'); }
    if (s.step === 'day') {
      s.day = text; s.step = 'confirm';
      const list = s.cart.map(c => `- ${c.name} × ${c.qty} ${c.unit} = ${c.price * c.qty}ج`).join('\n');
      const total = s.cart.reduce((a, c) => a + c.price * c.qty, 0);
      s.orderText = `${list}\nالإجمالي: ${total}ج`;
      return send(`راجع طلبك 👇\n${s.orderText}\nالاسم: ${s.name}\nالعنوان: ${s.address}\nالموبايل: ${s.phone}\nيوم الاستلام: ${s.day}\nالتوصيل: على حسابك للمندوب حسب المسافة 🛵\n\nاكتب 1 للتأكيد أو 0 للإلغاء`);
    }
    if (s.step === 'confirm') {
      s.step = 'main';
      if (text !== '1') { s.cart = []; return send('اتلغى الطلب، اكتب منيو عشان تبدأ من الأول'); }
      await send('تم تأكيد طلبك من مطبخ الخير ✅ هنكلمك للتأكيد قبل التجهيز');
      const order = `🛵 أوردر جديد - مطبخ الخير\n${s.orderText}\nالاسم: ${s.name}\nالعنوان: ${s.address}\nالموبايل: ${s.phone}\nيوم الاستلام: ${s.day}\nرقم الواتساب: ${from.split('@')[0]}`;
      s.cart = [];
      return sock.sendMessage(OWNER, { text: order });
    }

    if (text.includes('السلام عليكم')) {
      s.step = 'main';
      return send(`وعليكم السلام ورحمة الله وبركاته 👋\nأهلاً بيك يا ${name} في مطبخ الخير 🍀\n\nاكتب **منيو** عشان تشوف كل حاجة`);
    }
    if (text === 'منيو' || text === 'المنيو' || text === 'menu') {
      s.step = 'item';
      return send(MENU);
    }
    return;
  });
}
start();
