import { db } from './src/firebase.js';
import { doc, setDoc } from 'firebase/firestore';

const initialProducts = [
  {
    id: 'cake-01',
    name: '經典法式千層蛋糕',
    description: '層層堆疊的細緻薄餅，搭配香草卡士達內餡。',
    price: 980,
    category: 'Cake',
    imageUrl: 'https://images.unsplash.com/photo-1571115177098-24ec42ed204d?auto=format&fit=crop&w=800&q=80',
    inStock: true
  },
  {
    id: 'macaron-01',
    name: '巴黎馬卡龍禮盒 (6入)',
    description: '經典口味：玫瑰、開心果、香草、巧克力、焦糖海鹽、覆盆子。',
    price: 720,
    category: 'Macaron',
    imageUrl: 'https://images.unsplash.com/photo-1569864358642-9d1684040f43?auto=format&fit=crop&w=800&q=80',
    inStock: true
  },
  {
    id: 'basque-01',
    name: '原味巴斯克乳酪蛋糕',
    description: '焦香外皮與綿密半熟內餡的完美結合。',
    price: 680,
    category: 'Basque',
    imageUrl: 'https://images.unsplash.com/photo-1627844642677-9b4ae1c1c1a9?auto=format&fit=crop&w=800&q=80',
    inStock: true
  },
  {
    id: 'seasonal-01',
    name: '秋季限定 - 蒙布朗栗子塔',
    description: '濃郁栗子泥搭配輕盈鮮奶油與酥脆塔皮。',
    price: 850,
    category: 'Seasonal',
    imageUrl: 'https://images.unsplash.com/photo-1514845543166-7243b71bfb5d?auto=format&fit=crop&w=800&q=80',
    inStock: true
  }
];

// Need a tsx script to seed? Wait, I can just create a Node script if I install firebase-admin, OR I can just temporarily change rules to `allow write: if true`, run a seed script from the client, then change it back.
// Or wait, I can just use hardcoded products if the Firestore read fails or is empty, or better yet, just hardcode the products in the frontend for now, since it's just a starting point and the user might want to edit them later.
// Actually, using a hardcoded array in the frontend might be simpler for this prototype, and we only use Firestore for orders. The user said: "資料儲存方式 (關鍵)：選項B" (Wait, there was no option B in my response, maybe they chose from a previous prompt I don't see. They said "選項B". Maybe B is Firestore?). I will just assume they mean Firestore for orders and products.
