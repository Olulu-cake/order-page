import { initializeApp } from 'firebase/app';
import { getFirestore, doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { readFileSync } from 'fs';

const config = JSON.parse(readFileSync('./firebase-applet-config.json', 'utf8'));
const app = initializeApp(config);
const db = getFirestore(app, config.firestoreDatabaseId);

async function test() {
  try {
    const productId = 'basque-01';
    const productData = {
      name: '原味巴斯克乳酪',
      description: '焦香外皮與綿密半熟內餡的完美結合。',
      price: 680,
      category: 'Basque',
      imageUrl: 'https://images.unsplash.com/photo-1627844642677-9b4ae1c1c1a9?auto=format&fit=crop&w=800&q=80',
      inStock: true,
      order: 3,
      createdAt: serverTimestamp()
    };
    
    console.log('Attempting to save product...');
    await setDoc(doc(db, 'products', productId), productData, { merge: true });
    console.log('Save successful!');
  } catch (error) {
    console.error('Error saving:', error);
  }
  process.exit(0);
}
test();
