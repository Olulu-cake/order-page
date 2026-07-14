import { initializeApp } from 'firebase/app';
import { getFirestore, doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { readFileSync } from 'fs';

const config = JSON.parse(readFileSync('./firebase-applet-config.json', 'utf8'));
const app = initializeApp(config);
const db = getFirestore(app, config.firestoreDatabaseId);

async function test() {
  try {
    const productId = 'cake-01';
    const docSnap = await getDoc(doc(db, 'products', productId));
    if (!docSnap.exists()) {
      console.log('Document cake-01 does not exist');
      process.exit(1);
    }
    const editingProduct = { id: docSnap.id, ...docSnap.data() };
    console.log('Fetched product:', editingProduct);

    const productData = {
      name: editingProduct.name + ' (Edit)',
      description: editingProduct.description || '',
      price: Number(editingProduct.price) || 0,
      category: editingProduct.category || 'Seasonal',
      imageUrl: editingProduct.imageUrl || '',
      inStock: editingProduct.inStock ?? true,
      order: editingProduct.order ?? 0,
      createdAt: editingProduct.createdAt || serverTimestamp()
    };
    
    console.log('Attempting to save edited product:', productData);
    await setDoc(doc(db, 'products', productId), productData, { merge: true });
    console.log('Save successful!');
  } catch (error) {
    console.error('Error saving:', error);
  }
  process.exit(0);
}
test();
