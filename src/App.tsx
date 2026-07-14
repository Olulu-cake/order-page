/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { ShoppingBag, Search, Menu, X, ChevronRight, Check, User as UserIcon, Upload, GripVertical } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { auth, db, handleFirestoreError, OperationType, testConnection, logDebug } from './firebase';
import { collection, doc, setDoc, getDoc, serverTimestamp, getDocs, deleteDoc, Timestamp } from 'firebase/firestore';
import { signInWithEmailAndPassword, createUserWithEmailAndPassword, signOut, onAuthStateChanged, User } from 'firebase/auth';

// Types
type Category = 'Cake' | 'Macaron' | 'Basque' | 'Seasonal';

interface Product {
  id: string;
  name: string;
  description: string;
  price: number;
  category: Category;
  imageUrl: string;
  inStock: boolean;
  order?: number;
  createdAt?: any;
}

interface CartItem {
  product: Product;
  quantity: number;
}

// Mock Data (will be used if Firestore is empty or for initial display)
const INITIAL_PRODUCTS: Product[] = [
  {
    id: 'seasonal-01',
    name: '秋季限定 栗子蒙布朗',
    description: '濃郁法國栗子泥搭配輕盈鮮奶油與酥脆塔皮。',
    price: 850,
    category: 'Seasonal',
    imageUrl: 'https://images.unsplash.com/photo-1514845543166-7243b71bfb5d?auto=format&fit=crop&w=800&q=80',
    inStock: true,
    order: 0
  },
  {
    id: 'cake-01',
    name: '經典法式千層',
    description: '層層堆疊的細緻薄餅，搭配大溪地香草卡士達內餡。',
    price: 980,
    category: 'Cake',
    imageUrl: 'https://images.unsplash.com/photo-1571115177098-24ec42ed204d?auto=format&fit=crop&w=800&q=80',
    inStock: true,
    order: 1
  },
  {
    id: 'macaron-01',
    name: '巴黎時光禮盒 (6入)',
    description: '玫瑰、開心果、香草、巧克力、焦糖海鹽、覆盆子。',
    price: 720,
    category: 'Macaron',
    imageUrl: 'https://images.unsplash.com/photo-1569864358642-9d1684040f43?auto=format&fit=crop&w=800&q=80',
    inStock: true,
    order: 2
  },
  {
    id: 'basque-01',
    name: '原味巴斯克乳酪',
    description: '焦香外皮與綿密半熟內餡的完美結合。',
    price: 680,
    category: 'Basque',
    imageUrl: 'https://images.unsplash.com/photo-1627844642677-9b4ae1c1c1a9?auto=format&fit=crop&w=800&q=80',
    inStock: true,
    order: 3
  }
];

export default function App() {
  const [activeTab, setActiveTab] = useState<'home' | 'cart' | 'lookup' | 'admin'>('home');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [products, setProducts] = useState<Product[]>(INITIAL_PRODUCTS);
  const [isLoadingProducts, setIsLoadingProducts] = useState(true);
  const [productsError, setProductsError] = useState<string | null>(null);
  const [viewingProduct, setViewingProduct] = useState<Product | null>(null);
  
  // Admin State
  const [adminTabStatus, setAdminTabStatus] = useState<'locked' | 'unlocked'>('locked');
  const [adminPasswordInput, setAdminPasswordInput] = useState('');
  const [editingProduct, setEditingProduct] = useState<Partial<Product> | null>(null);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const [dragEnabledIndex, setDragEnabledIndex] = useState<number | null>(null);
  
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [orderLookupId, setOrderLookupId] = useState('');
  const [lookupResult, setLookupResult] = useState<any>(null);
  const [lookupError, setLookupError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Auth & Profile State
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<any>(null);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState('');

  // Checkout Form State
  const [checkoutData, setCheckoutData] = useState({
    customerName: '',
    customerPhone: '',
    deliveryMethod: 'pickup',
    deliveryAddress: '',
    pickupTime: '',
  });

  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' | 'info' } | null>(null);

  const showToast = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
    setToast({ message, type });
  };

  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => {
        setToast(null);
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; error?: string } | null>(null);
  const [isTestingConn, setIsTestingConn] = useState(false);

  const runDiagnostics = async () => {
    setIsTestingConn(true);
    const result = await testConnection();
    setTestResult(result);
    setIsTestingConn(false);
  };

  useEffect(() => {
    runDiagnostics();
    fetchProducts();
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);
      if (user) {
        try {
          const docRef = doc(db, 'users', user.uid);
          const docSnap = await getDoc(docRef);
          if (docSnap.exists()) {
            const data = docSnap.data();
            setUserProfile(data);
            setCheckoutData(prev => ({
              ...prev,
              customerName: data.name || prev.customerName,
              customerPhone: data.phone || prev.customerPhone,
              deliveryAddress: data.address || prev.deliveryAddress,
            }));
          }
        } catch (error) {
          console.error("Failed to load profile:", error);
        }
      } else {
        setUserProfile(null);
      }
    });
    return () => unsubscribe();
  }, []);

  const fetchProducts = async () => {
    setIsLoadingProducts(true);
    setProductsError(null);
    logDebug('fetchProducts: Starting database fetch for products...');
    
    // Timeout utility
    const promiseWithTimeout = <T,>(promise: Promise<T>, ms: number, errMsg: string): Promise<T> => {
      return new Promise<T>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(errMsg)), ms);
        promise
          .then(res => { clearTimeout(timer); resolve(res); })
          .catch(err => { clearTimeout(timer); reject(err); });
      });
    };

    try {
      // Set a 6 second timeout to fetch products so the application never hangs on misconfigured databases
      const querySnapshot = await promiseWithTimeout(
        getDocs(collection(db, 'products')),
        6000,
        '資料庫連線逾時，請確認 Firebase 資料庫與規則設定是否正確。'
      );
      
      logDebug(`fetchProducts: Successfully retrieved products from DB. Count: ${querySnapshot.size}`);
      
      if (querySnapshot.empty) {
        logDebug('fetchProducts: Products collection is empty. Seeding initial products...');
        const seededProducts = INITIAL_PRODUCTS.map((p, i) => ({
          ...p,
          order: p.order !== undefined ? p.order : i,
          createdAt: new Date()
        }));
        try {
          await Promise.all(seededProducts.map(p => setDoc(doc(db, 'products', p.id), p)));
          logDebug('fetchProducts: Successfully seeded initial products to DB.');
        } catch (seedErr) {
          logDebug(`fetchProducts: Database seeding failed (continuing in-memory fallback): ${seedErr instanceof Error ? seedErr.message : String(seedErr)}`);
        }
        setProducts(seededProducts);
      } else {
        const fetchedDocs = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as any));
        let needHealing = false;
        let healWroteCount = 0;
        let healFailCount = 0;
        
        const healedProducts = await Promise.all(fetchedDocs.map(async (p, i) => {
          const initial = INITIAL_PRODUCTS.find(ip => ip.id === p.id) || INITIAL_PRODUCTS[0];
          let healed = false;
          const updatedProduct = { ...p };
          
          if (!updatedProduct.name) { updatedProduct.name = initial.name; healed = true; }
          if (updatedProduct.description === undefined) { updatedProduct.description = initial.description; healed = true; }
          if (updatedProduct.price === undefined) { updatedProduct.price = initial.price; healed = true; }
          if (!updatedProduct.category) { updatedProduct.category = initial.category; healed = true; }
          if (updatedProduct.imageUrl === undefined) { updatedProduct.imageUrl = initial.imageUrl; healed = true; }
          if (updatedProduct.inStock === undefined) { updatedProduct.inStock = initial.inStock ?? true; healed = true; }
          if (updatedProduct.order === undefined) { updatedProduct.order = initial.order !== undefined ? initial.order : i; healed = true; }
          if (!updatedProduct.createdAt) { updatedProduct.createdAt = new Date(); healed = true; }
          
          if (healed) {
            needHealing = true;
            // Only write back to Firestore if user is logged in (admin), otherwise heal strictly in-memory
            // This prevents general users from seeing permission errors during read operations!
            if (auth.currentUser) {
              try {
                await setDoc(doc(db, 'products', p.id), updatedProduct);
                healWroteCount++;
              } catch (writeErr) {
                healFailCount++;
              }
            } else {
              healFailCount++;
            }
          }
          
          return updatedProduct as Product;
        }));
        
        if (needHealing) {
          logDebug(`fetchProducts: Self-healed missing fields. Wrote to DB: ${healWroteCount}, Skipped/In-Memory: ${healFailCount}`);
        }
        
        healedProducts.sort((a, b) => (a.order ?? 9999) - (b.order ?? 9999));
        setProducts(healedProducts);
        logDebug(`fetchProducts: Successfully set products state with ${healedProducts.length} items. IDs: ${healedProducts.map(p => p.id).join(', ')}`);
      }
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      logDebug(`fetchProducts ERROR: ${errorMsg}`);
      setProductsError(errorMsg);
      setProducts(INITIAL_PRODUCTS);
    } finally {
      setIsLoadingProducts(false);
    }
  };

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showToast('請選擇圖片檔案', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;
        
        const MAX_WIDTH = 800;
        const MAX_HEIGHT = 800;
        
        if (width > height) {
          if (width > MAX_WIDTH) {
            height = Math.round((height * MAX_WIDTH) / width);
            width = MAX_WIDTH;
          }
        } else {
          if (height > MAX_HEIGHT) {
            width = Math.round((width * MAX_HEIGHT) / height);
            height = MAX_HEIGHT;
          }
        }
        
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);
        
        const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        setEditingProduct(prev => prev ? { ...prev, imageUrl: dataUrl } : prev);
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const adminPassword = import.meta.env.VITE_ADMIN_PASSWORD || 'admin123';
    if (adminPasswordInput === adminPassword) {
      setAdminTabStatus('unlocked');
      setAdminPasswordInput('');
      showToast('成功解鎖商品管理頁面！', 'success');
    } else {
      showToast('密碼錯誤，請輸入正確的管理員密碼', 'error');
    }
  };

  const saveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;
    setIsSubmitting(true);
    try {
      const isNew = !editingProduct.id;
      const productId = isNew ? `prod-${Date.now()}` : editingProduct.id!;
      
      const productData: any = {
        name: (editingProduct.name || '').trim(),
        description: (editingProduct.description || '').trim(),
        price: Number(editingProduct.price) || 0,
        category: editingProduct.category || 'Seasonal',
        imageUrl: (editingProduct.imageUrl || '').trim(),
        inStock: editingProduct.inStock ?? true,
        order: isNew ? products.length : (editingProduct.order ?? 0)
      };
      
      // Ensure createdAt is always present to satisfy database schema and rules validation
      let finalCreatedAt = serverTimestamp();
      if (!isNew && editingProduct.createdAt) {
        const ca = editingProduct.createdAt;
        if (ca instanceof Timestamp) {
          finalCreatedAt = ca;
        } else if (ca && typeof ca === 'object') {
          if ('seconds' in ca && 'nanoseconds' in ca) {
            finalCreatedAt = new Timestamp(ca.seconds, ca.nanoseconds);
          } else if (ca instanceof Date) {
            finalCreatedAt = Timestamp.fromDate(ca);
          } else if (typeof ca.toDate === 'function') {
            finalCreatedAt = Timestamp.fromDate(ca.toDate());
          }
        }
      }
      productData.createdAt = finalCreatedAt;

      // Overwrite completely to guarantee the document conforms exactly to the schema, with no stale/corrupted leftovers.
      await setDoc(doc(db, 'products', productId), productData);
      showToast(isNew ? '商品已新增成功！' : '商品資訊已更新成功！', 'success');
      setEditingProduct(null);
      await fetchProducts();
    } catch (error) {
      console.error("Error saving product:", error);
      showToast('儲存失敗：' + (error instanceof Error ? error.message : String(error)), 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (draggedIndex === null || draggedIndex === index) return;
    
    const newProducts = [...products];
    const draggedProduct = newProducts[draggedIndex];
    
    newProducts.splice(draggedIndex, 1);
    newProducts.splice(index, 0, draggedProduct);
    
    setProducts(newProducts);
    setDraggedIndex(index);
  };

  const handleDragEnd = async () => {
    setDraggedIndex(null);
    setDragEnabledIndex(null);
    
    try {
      const batchPromises = products.map((product, index) => {
        if (product.order !== index) {
          product.order = index;
          return setDoc(doc(db, 'products', product.id), { order: index }, { merge: true });
        }
        return Promise.resolve();
      });
      await Promise.all(batchPromises);
    } catch (error) {
      console.error("Error saving dragged order:", error);
      fetchProducts();
    }
  };

  const handleTouchStart = (index: number) => {
    setDraggedIndex(index);
    setDragEnabledIndex(index);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (draggedIndex === null) return;
    
    const touch = e.touches[0];
    const targetElement = document.elementFromPoint(touch.clientX, touch.clientY);
    if (!targetElement) return;
    
    const row = targetElement.closest('tr[data-index]');
    if (row) {
      const newIndex = parseInt(row.getAttribute('data-index') || '', 10);
      if (!isNaN(newIndex) && newIndex !== draggedIndex) {
        const newProducts = [...products];
        const draggedProduct = newProducts[draggedIndex];
        newProducts.splice(draggedIndex, 1);
        newProducts.splice(newIndex, 0, draggedProduct);
        
        setProducts(newProducts);
        setDraggedIndex(newIndex);
      }
    }
  };

  const deleteProduct = async (productId: string) => {
    let confirmed = false;
    try {
      confirmed = window.confirm('確定要刪除此商品嗎？');
    } catch (e) {
      // Fallback if sandboxed iframe blocks confirm modals
      confirmed = true;
    }
    if (!confirmed) return;
    try {
      await deleteDoc(doc(db, 'products', productId));
      showToast('商品已成功刪除', 'success');
      fetchProducts();
    } catch (error) {
      console.error("Error deleting product:", error);
      showToast('刪除失敗', 'error');
    }
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setIsSubmitting(true);
    try {
      if (authMode === 'login') {
        await signInWithEmailAndPassword(auth, authEmail, authPassword);
      } else {
        const userCredential = await createUserWithEmailAndPassword(auth, authEmail, authPassword);
        // Create initial empty profile
        await setDoc(doc(db, 'users', userCredential.user.uid), {
          name: '',
          phone: '',
          address: '',
          updatedAt: serverTimestamp()
        });
      }
      setAuthEmail('');
      setAuthPassword('');
    } catch (error: any) {
      setAuthError(error.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const updateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setIsSubmitting(true);
    try {
      await setDoc(doc(db, 'users', currentUser.uid), {
        name: userProfile?.name || '',
        phone: userProfile?.phone || '',
        address: userProfile?.address || '',
        updatedAt: serverTimestamp()
      });
      showToast('會員資料已更新成功！', 'success');
    } catch (error) {
      console.error("Failed to update profile", error);
      showToast('更新失敗：' + (error instanceof Error ? error.message : String(error)), 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const addToCart = (product: Product) => {
    setCart(prev => {
      const existing = prev.find(item => item.product.id === product.id);
      if (existing) {
        return prev.map(item => 
          item.product.id === product.id 
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }
      return [...prev, { product, quantity: 1 }];
    });
  };

  const removeFromCart = (productId: string) => {
    setCart(prev => prev.filter(item => item.product.id !== productId));
  };

  const updateQuantity = (productId: string, delta: number) => {
    setCart(prev => prev.map(item => {
      if (item.product.id === productId) {
        const newQuantity = Math.max(1, item.quantity + delta);
        return { ...item, quantity: newQuantity };
      }
      return item;
    }));
  };

  const totalAmount = cart.reduce((sum, item) => sum + (item.product.price * item.quantity), 0);

  const generateOrderId = () => {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let result = 'ORD-';
    for (let i = 0; i < 6; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return result;
  };

  const submitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    
    try {
      const orderId = generateOrderId();
      const orderData = {
        orderNumber: orderId,
        customerName: checkoutData.customerName,
        customerPhone: checkoutData.customerPhone,
        deliveryMethod: checkoutData.deliveryMethod,
        deliveryAddress: checkoutData.deliveryAddress,
        pickupTime: checkoutData.pickupTime,
        items: cart.map(item => ({
          productId: item.product.id,
          name: item.product.name,
          quantity: item.quantity,
          price: item.product.price
        })),
        totalAmount,
        status: 'pending',
        createdAt: serverTimestamp(),
        userId: currentUser ? currentUser.uid : ''
      };

      const docRef = doc(db, 'orders', orderId);
      await setDoc(docRef, orderData);
      
      setCart([]);
      setLookupResult(orderData); // Show success view
      setActiveTab('lookup');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'orders');
      showToast('訂單建立失敗，請稍後再試。', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const lookupOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError('');
    setLookupResult(null);
    setIsSubmitting(true);

    try {
      const cleanId = orderLookupId.trim().toUpperCase();
      const docRef = doc(db, 'orders', cleanId);
      const docSnap = await getDoc(docRef);

      if (docSnap.exists()) {
        setLookupResult(docSnap.data());
      } else {
        setLookupError('找不到此訂單，請確認訂單編號是否正確。');
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, 'orders');
      setLookupError('查詢發生錯誤，請稍後再試。');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FDFBF7] text-[#5A5045] font-sans selection:bg-[#E8DFD5]">
      {/* Header */}
      <header className="sticky top-0 z-50 bg-[#FDFBF7]/80 backdrop-blur-md border-b border-[#E8DFD5]">
        <div className="max-w-6xl mx-auto px-4 h-16 flex items-center justify-between">
          <h1 
            className="text-xl font-medium tracking-widest cursor-pointer"
            onClick={() => { setActiveTab('home'); setViewingProduct(null); }}
          >
            O'lulu CakeArt
          </h1>
          
          <nav className="hidden md:flex items-center gap-8 text-sm tracking-widest">
            <button onClick={() => { setActiveTab('home'); setViewingProduct(null); }} className={`hover:text-[#8A7B6B] transition-colors ${activeTab === 'home' ? 'font-semibold' : ''}`}>所有品項</button>
            <button onClick={() => setActiveTab('lookup')} className={`hover:text-[#8A7B6B] transition-colors ${activeTab === 'lookup' ? 'font-semibold' : ''}`}>訂單查詢</button>
            <button onClick={() => setActiveTab('admin')} className={`hover:text-[#8A7B6B] transition-colors ${activeTab === 'admin' ? 'font-semibold' : ''}`}>商品管理</button>
            <button 
              onClick={() => setActiveTab('cart')} 
              className="relative hover:text-[#8A7B6B] transition-colors flex items-center gap-2"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>購物車</span>
              {cart.length > 0 && (
                <span className="absolute -top-2 -right-3 bg-[#8A7B6B] text-white text-[10px] w-4 h-4 rounded-full flex items-center justify-center">
                  {cart.length}
                </span>
              )}
            </button>
          </nav>

          <button className="md:hidden p-2" onClick={() => setIsMenuOpen(true)}>
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Mobile Menu */}
      <AnimatePresence>
        {isMenuOpen && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[60] bg-[#FDFBF7]"
          >
            <div className="p-4 flex justify-end">
              <button onClick={() => setIsMenuOpen(false)} className="p-2">
                <X className="w-6 h-6" />
              </button>
            </div>
            <div className="flex flex-col items-center gap-8 mt-12 text-lg tracking-widest">
              <button onClick={() => { setActiveTab('home'); setViewingProduct(null); setIsMenuOpen(false); }}>所有品項</button>
              <button onClick={() => { setActiveTab('lookup'); setIsMenuOpen(false); }}>訂單查詢</button>
              <button onClick={() => { setActiveTab('admin'); setIsMenuOpen(false); }}>商品管理</button>
              <button onClick={() => { setActiveTab('cart'); setIsMenuOpen(false); }} className="flex items-center gap-2">
                購物車 ({cart.length})
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <main className="max-w-6xl mx-auto px-4 py-12">
        <AnimatePresence mode="wait">
          {activeTab === 'home' && !viewingProduct && (
            <motion.div
              key="home"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-16"
            >
              {/* Main Banner Hero */}
              {products.length > 0 && (
                <section 
                  className="overflow-hidden rounded-2xl bg-[#F4EFE6] border border-[#E8DFD5] grid grid-cols-1 md:grid-cols-12 cursor-pointer group transition-all hover:shadow-md"
                  onClick={() => {
                    if (products.length > 0) setViewingProduct(products[0]);
                  }}
                >
                  <div className="col-span-1 md:col-span-7 p-8 md:p-12 lg:p-16 flex flex-col justify-center">
                    <span className="text-sm tracking-widest uppercase mb-3 block font-medium text-[#8A7B6B]">主打推薦 Featured</span>
                    <h2 className="text-2xl md:text-4xl lg:text-5xl font-medium mb-4 leading-tight text-[#5A5045]">{products[0]?.name}</h2>
                    <p className="text-base md:text-lg text-[#7A6B5C] mb-8 leading-relaxed max-w-lg">{products[0]?.description}</p>
                    <div className="flex">
                      <span className="text-sm tracking-widest border-b border-[#5A5045] pb-1 font-medium text-[#5A5045] group-hover:border-b-2 transition-all">
                        查看詳情 ⟶
                      </span>
                    </div>
                  </div>
                  <div className="col-span-1 md:col-span-5 relative aspect-[16/10] md:aspect-auto min-h-[300px] md:min-h-[400px] overflow-hidden bg-[#E8DFD5]">
                    <img 
                      src={products[0]?.imageUrl || "https://images.unsplash.com/photo-1514845543166-7243b71bfb5d?auto=format&fit=crop&w=1200&q=80"}
                      alt={products[0]?.name || "Featured"} 
                      className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
                    />
                  </div>
                </section>
              )}

              {/* Product Grid */}
              {products.length > 1 && (
              <section>
                <h3 className="text-2xl font-medium mb-8 text-center tracking-widest">所有品項 All Items</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
                  {products.slice(1).map(product => (
                    <div key={product.id} className="group cursor-pointer" onClick={() => setViewingProduct(product)}>
                      <div className="aspect-square rounded-xl overflow-hidden mb-4 bg-[#F4EFE6]">
                        <img 
                          src={product.imageUrl} 
                          alt={product.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        />
                      </div>
                      <div className="flex justify-between items-start mb-2">
                        <h4 className="font-medium text-lg group-hover:text-[#8A7B6B] transition-colors">{product.name}</h4>
                        <span className="text-[#8A7B6B]">NT$ {product.price}</span>
                      </div>
                      <p className="text-sm text-[#8A7B6B] line-clamp-2">{product.description}</p>
                    </div>
                  ))}
                </div>
              </section>
              )}
            </motion.div>
          )}

          {activeTab === 'home' && viewingProduct && (
            <motion.div
              key="product-detail"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="max-w-4xl mx-auto"
            >
              <button 
                onClick={() => setViewingProduct(null)}
                className="mb-8 flex items-center gap-2 text-[#8A7B6B] hover:text-[#5A5045] transition-colors"
              >
                <ChevronRight className="w-4 h-4 rotate-180" /> 返回所有品項
              </button>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-12">
                <div className="aspect-square rounded-2xl overflow-hidden bg-[#F4EFE6]">
                  <img 
                    src={viewingProduct.imageUrl} 
                    alt={viewingProduct.name}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex flex-col justify-center">
                  <span className="text-sm tracking-widest text-[#8A7B6B] mb-2 uppercase">{viewingProduct.category}</span>
                  <h2 className="text-3xl font-medium mb-4">{viewingProduct.name}</h2>
                  <p className="text-2xl text-[#8A7B6B] mb-8">NT$ {viewingProduct.price}</p>
                  
                  <div className="mb-8">
                    <h4 className="font-medium mb-2">商品描述</h4>
                    <p className="text-[#8A7B6B] leading-relaxed whitespace-pre-line">{viewingProduct.description}</p>
                  </div>
                  
                  <div className="mb-8 flex items-center gap-2">
                    <span className={`inline-block px-3 py-1 rounded text-sm ${viewingProduct.inStock ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                      {viewingProduct.inStock ? '有現貨' : '售完'}
                    </span>
                  </div>
                  
                  <button 
                    onClick={() => {
                      addToCart(viewingProduct);
                      setViewingProduct(null);
                    }}
                    disabled={!viewingProduct.inStock}
                    className="w-full bg-[#5A5045] text-white py-4 rounded-full text-sm tracking-widest hover:bg-[#4A4138] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {viewingProduct.inStock ? '加入購物車' : '目前售完'}
                  </button>
                </div>
              </div>
            </motion.div>
          )}

          {activeTab === 'cart' && (
            <motion.div
              key="cart"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="max-w-3xl mx-auto"
            >
              <h2 className="text-2xl font-medium mb-8 tracking-widest text-center">購物車</h2>
              
              {cart.length === 0 ? (
                <div className="text-center py-20 text-[#8A7B6B]">
                  <p className="mb-6">購物車是空的</p>
                  <button 
                    onClick={() => { setActiveTab('home'); setViewingProduct(null); }}
                    className="border border-[#5A5045] text-[#5A5045] px-8 py-3 rounded-full text-sm tracking-widest hover:bg-[#5A5045] hover:text-white transition-colors"
                  >
                    繼續購物
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-5 gap-12">
                  <div className="lg:col-span-3 space-y-6">
                    {cart.map(item => (
                      <div key={item.product.id} className="flex gap-4 border-b border-[#E8DFD5] pb-6">
                        <img src={item.product.imageUrl} alt={item.product.name} className="w-24 h-24 object-cover rounded-lg" />
                        <div className="flex-1">
                          <h4 className="font-medium mb-1">{item.product.name}</h4>
                          <p className="text-[#8A7B6B] text-sm mb-4">NT$ {item.product.price}</p>
                          <div className="flex items-center gap-4">
                            <div className="flex items-center border border-[#E8DFD5] rounded-full px-2">
                              <button onClick={() => updateQuantity(item.product.id, -1)} className="px-2 py-1 text-lg">-</button>
                              <span className="px-2 text-sm">{item.quantity}</span>
                              <button onClick={() => updateQuantity(item.product.id, 1)} className="px-2 py-1 text-lg">+</button>
                            </div>
                            <button 
                              onClick={() => removeFromCart(item.product.id)}
                              className="text-xs text-[#8A7B6B] underline"
                            >
                              移除
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Checkout Form */}
                  <div className="lg:col-span-2 bg-[#F4EFE6] p-6 rounded-2xl h-fit">
                    <h3 className="font-medium mb-6 text-lg">訂單資訊</h3>
                    <form onSubmit={submitOrder} className="space-y-4">
                      <div>
                        <label className="block text-sm mb-1">姓名</label>
                        <input 
                          required
                          type="text" 
                          value={checkoutData.customerName}
                          onChange={e => setCheckoutData({...checkoutData, customerName: e.target.value})}
                          className="w-full bg-white border border-[#E8DFD5] rounded-lg px-4 py-2 text-sm focus:outline-none focus:border-[#5A5045]"
                        />
                      </div>
                      <div>
                        <label className="block text-sm mb-1">聯絡電話</label>
                        <input 
                          required
                          type="tel" 
                          value={checkoutData.customerPhone}
                          onChange={e => setCheckoutData({...checkoutData, customerPhone: e.target.value})}
                          className="w-full bg-white border border-[#E8DFD5] rounded-lg px-4 py-2 text-sm focus:outline-none focus:border-[#5A5045]"
                        />
                      </div>
                      <div>
                        <label className="block text-sm mb-1">取貨方式</label>
                        <select 
                          value={checkoutData.deliveryMethod}
                          onChange={e => setCheckoutData({...checkoutData, deliveryMethod: e.target.value})}
                          className="w-full bg-white border border-[#E8DFD5] rounded-lg px-4 py-2 text-sm focus:outline-none focus:border-[#5A5045]"
                        >
                          <option value="pickup">工作室自取</option>
                          <option value="delivery">宅配運送</option>
                        </select>
                      </div>

                      {checkoutData.deliveryMethod === 'pickup' ? (
                        <div>
                          <label className="block text-sm mb-1">預計取貨時間</label>
                          <input 
                            required
                            type="datetime-local" 
                            value={checkoutData.pickupTime}
                            onChange={e => setCheckoutData({...checkoutData, pickupTime: e.target.value})}
                            className="w-full bg-white border border-[#E8DFD5] rounded-lg px-4 py-2 text-sm focus:outline-none focus:border-[#5A5045]"
                          />
                        </div>
                      ) : (
                        <div>
                          <label className="block text-sm mb-1">收件地址</label>
                          <input 
                            required
                            type="text" 
                            value={checkoutData.deliveryAddress}
                            onChange={e => setCheckoutData({...checkoutData, deliveryAddress: e.target.value})}
                            className="w-full bg-white border border-[#E8DFD5] rounded-lg px-4 py-2 text-sm focus:outline-none focus:border-[#5A5045]"
                          />
                        </div>
                      )}

                      <div className="pt-4 mt-4 border-t border-[#E8DFD5]">
                        <div className="flex justify-between font-medium text-lg mb-6">
                          <span>總計</span>
                          <span>NT$ {totalAmount}</span>
                        </div>
                        <button 
                          disabled={isSubmitting}
                          type="submit"
                          className="w-full bg-[#5A5045] text-white py-3 rounded-full text-sm tracking-widest hover:bg-[#4A4138] transition-colors disabled:opacity-50"
                        >
                          {isSubmitting ? '處理中...' : '送出訂單'}
                        </button>
                      </div>
                    </form>
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {activeTab === 'lookup' && (
            <motion.div
              key="lookup"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="max-w-xl mx-auto"
            >
              {!lookupResult || !lookupResult.orderNumber ? (
                <>
                  <div className="text-center mb-8">
                    <Search className="w-12 h-12 mx-auto mb-4 text-[#8A7B6B]" />
                    <h2 className="text-2xl font-medium mb-2 tracking-widest">訂單查詢</h2>
                    <p className="text-[#8A7B6B] text-sm">請輸入您的訂單編號以查詢進度</p>
                  </div>

                  <form onSubmit={lookupOrder} className="flex gap-4">
                    <input 
                      type="text" 
                      value={orderLookupId}
                      onChange={e => setOrderLookupId(e.target.value)}
                      placeholder="例如: ORD-XXXXXX"
                      className="flex-1 bg-white border border-[#E8DFD5] rounded-lg px-4 py-3 focus:outline-none focus:border-[#5A5045]"
                    />
                    <button 
                      type="submit"
                      disabled={isSubmitting || !orderLookupId}
                      className="bg-[#5A5045] text-white px-8 py-3 rounded-lg text-sm tracking-widest hover:bg-[#4A4138] transition-colors disabled:opacity-50"
                    >
                      查詢
                    </button>
                  </form>
                  {lookupError && (
                    <p className="text-red-500 mt-4 text-sm text-center">{lookupError}</p>
                  )}
                </>
              ) : (
                <div className="bg-white border border-[#E8DFD5] p-8 rounded-2xl shadow-sm">
                  <div className="flex items-center gap-3 text-green-600 mb-6 border-b border-[#E8DFD5] pb-6">
                    <div className="w-8 h-8 bg-green-100 rounded-full flex items-center justify-center">
                      <Check className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="font-medium text-lg text-[#5A5045]">訂單已成立</h3>
                      <p className="text-sm text-[#8A7B6B]">編號：{lookupResult.orderNumber}</p>
                    </div>
                  </div>

                  <div className="space-y-6">
                    <div>
                      <h4 className="text-sm text-[#8A7B6B] mb-2">訂購人資訊</h4>
                      <p className="font-medium">{lookupResult.customerName} ({lookupResult.customerPhone})</p>
                    </div>

                    <div>
                      <h4 className="text-sm text-[#8A7B6B] mb-2">取件方式</h4>
                      <p className="font-medium">
                        {lookupResult.deliveryMethod === 'pickup' ? '工作室自取' : '宅配運送'}
                      </p>
                      {lookupResult.deliveryMethod === 'pickup' ? (
                        <p className="text-sm mt-1">{new Date(lookupResult.pickupTime).toLocaleString()}</p>
                      ) : (
                        <p className="text-sm mt-1">{lookupResult.deliveryAddress}</p>
                      )}
                    </div>

                    <div>
                      <h4 className="text-sm text-[#8A7B6B] mb-3">訂單內容</h4>
                      <div className="space-y-3">
                        {lookupResult.items?.map((item: any, i: number) => (
                          <div key={i} className="flex justify-between text-sm">
                            <span>{item.name} x {item.quantity}</span>
                            <span>NT$ {item.price * item.quantity}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="pt-4 border-t border-[#E8DFD5] flex justify-between font-medium text-lg">
                      <span>總計</span>
                      <span>NT$ {lookupResult.totalAmount}</span>
                    </div>
                  </div>

                  <button 
                    onClick={() => {
                      setLookupResult(null);
                      setOrderLookupId('');
                    }}
                    className="w-full mt-8 border border-[#5A5045] py-3 rounded-full text-sm tracking-widest hover:bg-[#5A5045] hover:text-white transition-colors"
                  >
                    返回查詢
                  </button>
                </div>
              )}
            </motion.div>
          )}

          {activeTab === 'account' && (
            <motion.div
              key="account"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="max-w-md mx-auto"
            >
              <div className="text-center mb-8">
                <UserIcon className="w-12 h-12 mx-auto mb-4 text-[#8A7B6B]" />
                <h2 className="text-2xl font-medium mb-2 tracking-widest">會員專區</h2>
              </div>

              {!currentUser ? (
                <div className="bg-white border border-[#E8DFD5] p-8 rounded-2xl shadow-sm">
                  <div className="flex gap-4 mb-8">
                    <button 
                      className={`flex-1 pb-2 text-center tracking-widest border-b-2 transition-colors ${authMode === 'login' ? 'border-[#5A5045] font-medium' : 'border-transparent text-[#8A7B6B]'}`}
                      onClick={() => { setAuthMode('login'); setAuthError(''); }}
                    >
                      登入
                    </button>
                    <button 
                      className={`flex-1 pb-2 text-center tracking-widest border-b-2 transition-colors ${authMode === 'register' ? 'border-[#5A5045] font-medium' : 'border-transparent text-[#8A7B6B]'}`}
                      onClick={() => { setAuthMode('register'); setAuthError(''); }}
                    >
                      註冊
                    </button>
                  </div>

                  <form onSubmit={handleAuth} className="space-y-4">
                    <div>
                      <label className="block text-sm mb-1">Email 信箱</label>
                      <input 
                        required
                        type="email" 
                        value={authEmail}
                        onChange={e => setAuthEmail(e.target.value)}
                        className="w-full bg-[#FDFBF7] border border-[#E8DFD5] rounded-lg px-4 py-3 text-sm focus:outline-none focus:border-[#5A5045]"
                      />
                    </div>
                    <div>
                      <label className="block text-sm mb-1">密碼</label>
                      <input 
                        required
                        type="password" 
                        value={authPassword}
                        onChange={e => setAuthPassword(e.target.value)}
                        minLength={6}
                        className="w-full bg-[#FDFBF7] border border-[#E8DFD5] rounded-lg px-4 py-3 text-sm focus:outline-none focus:border-[#5A5045]"
                      />
                    </div>
                    {authError && <p className="text-red-500 text-sm mt-2">{authError}</p>}
                    <button 
                      type="submit"
                      disabled={isSubmitting}
                      className="w-full bg-[#5A5045] text-white py-3 rounded-full text-sm tracking-widest hover:bg-[#4A4138] transition-colors mt-4 disabled:opacity-50"
                    >
                      {isSubmitting ? '處理中...' : (authMode === 'login' ? '登入' : '註冊會員')}
                    </button>
                  </form>
                </div>
              ) : (
                <div className="bg-white border border-[#E8DFD5] p-8 rounded-2xl shadow-sm">
                  <div className="flex justify-between items-center mb-6">
                    <p className="text-[#8A7B6B] text-sm">已登入：{currentUser.email}</p>
                    <button 
                      onClick={() => signOut(auth)}
                      className="text-sm underline text-[#8A7B6B] hover:text-[#5A5045]"
                    >
                      登出
                    </button>
                  </div>

                  <form onSubmit={updateProfile} className="space-y-4">
                    <h3 className="font-medium text-lg mb-4">會員資料</h3>
                    <div>
                      <label className="block text-sm mb-1">姓名</label>
                      <input 
                        type="text" 
                        value={userProfile?.name || ''}
                        onChange={e => setUserProfile({...userProfile, name: e.target.value})}
                        className="w-full bg-[#FDFBF7] border border-[#E8DFD5] rounded-lg px-4 py-2 text-sm focus:outline-none focus:border-[#5A5045]"
                      />
                    </div>
                    <div>
                      <label className="block text-sm mb-1">聯絡電話</label>
                      <input 
                        type="tel" 
                        value={userProfile?.phone || ''}
                        onChange={e => setUserProfile({...userProfile, phone: e.target.value})}
                        className="w-full bg-[#FDFBF7] border border-[#E8DFD5] rounded-lg px-4 py-2 text-sm focus:outline-none focus:border-[#5A5045]"
                      />
                    </div>
                    <div>
                      <label className="block text-sm mb-1">預設寄件地址</label>
                      <input 
                        type="text" 
                        value={userProfile?.address || ''}
                        onChange={e => setUserProfile({...userProfile, address: e.target.value})}
                        className="w-full bg-[#FDFBF7] border border-[#E8DFD5] rounded-lg px-4 py-2 text-sm focus:outline-none focus:border-[#5A5045]"
                      />
                    </div>
                    
                    <button 
                      type="submit"
                      disabled={isSubmitting}
                      className="w-full bg-[#F4EFE6] text-[#5A5045] py-3 rounded-full text-sm tracking-widest hover:bg-[#E8DFD5] transition-colors mt-6 disabled:opacity-50"
                    >
                      {isSubmitting ? '儲存中...' : '儲存資料'}
                    </button>
                  </form>
                </div>
              )}
            </motion.div>
          )}
          {activeTab === 'admin' && (
            <motion.div
              key="admin"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="max-w-4xl mx-auto"
            >
              <div className="text-center mb-8">
                <h2 className="text-2xl font-medium mb-2 tracking-widest">商品管理</h2>
              </div>
              
              {adminTabStatus === 'locked' ? (
                <div className="max-w-md mx-auto bg-white border border-[#E8DFD5] p-8 rounded-2xl shadow-sm">
                  <form onSubmit={handleAdminLogin} className="space-y-4">
                    <p className="text-sm text-center mb-4 text-[#8A7B6B]">請輸入管理員密碼以進入商品管理</p>
                    <div>
                      <input 
                        required
                        type="password" 
                        value={adminPasswordInput}
                        onChange={e => setAdminPasswordInput(e.target.value)}
                        placeholder="管理員密碼"
                        className="w-full bg-[#FDFBF7] border border-[#E8DFD5] rounded-lg px-4 py-3 text-sm focus:outline-none focus:border-[#5A5045] text-center"
                      />
                    </div>
                    <button 
                      type="submit"
                      className="w-full bg-[#5A5045] text-white py-3 rounded-full text-sm tracking-widest hover:bg-[#4A4138] transition-colors mt-4"
                    >
                      進入管理
                    </button>
                  </form>
                </div>
              ) : (
                <div className="space-y-8">
                  {/* Edit/Add Form */}
                  <div className="bg-white border border-[#E8DFD5] p-6 rounded-2xl shadow-sm">
                    <div className="flex justify-between items-center mb-6">
                      <h3 className="font-medium text-lg">{editingProduct ? (editingProduct.id ? '編輯商品' : '新增商品') : '新增商品'}</h3>
                      {!editingProduct && (
                        <button 
                          onClick={() => setEditingProduct({ name: '', description: '', price: 0, category: 'Cake', imageUrl: '', inStock: true })}
                          className="text-sm text-[#5A5045] underline"
                        >
                          + 新增
                        </button>
                      )}
                    </div>
                    
                    {editingProduct && (
                      <form onSubmit={saveProduct} className="space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div>
                            <label className="block text-sm mb-1">商品名稱</label>
                            <input 
                              required
                              type="text" 
                              value={editingProduct.name || ''}
                              onChange={e => setEditingProduct({...editingProduct, name: e.target.value})}
                              className="w-full bg-[#FDFBF7] border border-[#E8DFD5] rounded-lg px-4 py-2 text-sm focus:outline-none focus:border-[#5A5045]"
                            />
                          </div>
                          <div>
                            <label className="block text-sm mb-1">價格</label>
                            <input 
                              required
                              type="number" 
                              min="0"
                              value={editingProduct.price || 0}
                              onChange={e => setEditingProduct({...editingProduct, price: Number(e.target.value)})}
                              className="w-full bg-[#FDFBF7] border border-[#E8DFD5] rounded-lg px-4 py-2 text-sm focus:outline-none focus:border-[#5A5045]"
                            />
                          </div>
                          <div>
                            <label className="block text-sm mb-1">分類</label>
                            <select
                              value={editingProduct.category || 'Cake'}
                              onChange={e => setEditingProduct({...editingProduct, category: e.target.value as Category})}
                              className="w-full bg-[#FDFBF7] border border-[#E8DFD5] rounded-lg px-4 py-2 text-sm focus:outline-none focus:border-[#5A5045]"
                            >
                              <option value="Cake">Cake (蛋糕)</option>
                              <option value="Macaron">Macaron (馬卡龍)</option>
                              <option value="Basque">Basque (巴斯克)</option>
                              <option value="Seasonal">Seasonal (季節限定)</option>
                            </select>
                          </div>
                          <div>
                            <div className="flex justify-between items-end mb-1">
                              <label className="block text-sm">圖片網址</label>
                              <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                className="text-xs flex items-center gap-1 text-[#8A7B6B] hover:text-[#5A5045] transition-colors"
                              >
                                <Upload className="w-3 h-3" /> 上傳圖片
                              </button>
                            </div>
                            <input
                              type="file"
                              accept="image/*"
                              ref={fileInputRef}
                              onChange={handleImageUpload}
                              className="hidden"
                            />
                            <input 
                              required
                              type="text" 
                              value={editingProduct.imageUrl || ''}
                              onChange={e => setEditingProduct({...editingProduct, imageUrl: e.target.value})}
                              className="w-full bg-[#FDFBF7] border border-[#E8DFD5] rounded-lg px-4 py-2 text-sm focus:outline-none focus:border-[#5A5045]"
                              placeholder="請輸入圖片網址或上傳圖片"
                            />
                          </div>
                          <div className="md:col-span-2">
                            <label className="block text-sm mb-1">商品描述</label>
                            <textarea 
                              required
                              value={editingProduct.description || ''}
                              onChange={e => setEditingProduct({...editingProduct, description: e.target.value})}
                              className="w-full bg-[#FDFBF7] border border-[#E8DFD5] rounded-lg px-4 py-2 text-sm focus:outline-none focus:border-[#5A5045]"
                              rows={2}
                            />
                          </div>
                          <div className="md:col-span-2 flex items-center gap-2">
                            <input 
                              type="checkbox" 
                              id="inStock"
                              checked={editingProduct.inStock ?? true}
                              onChange={e => setEditingProduct({...editingProduct, inStock: e.target.checked})}
                              className="accent-[#5A5045]"
                            />
                            <label htmlFor="inStock" className="text-sm cursor-pointer">有現貨</label>
                          </div>
                        </div>
                        
                        <div className="flex gap-4 pt-4">
                          <button 
                            type="submit"
                            disabled={isSubmitting}
                            className="flex-1 bg-[#5A5045] text-white py-3 rounded-full text-sm tracking-widest hover:bg-[#4A4138] transition-colors disabled:opacity-50"
                          >
                            {isSubmitting ? '儲存中...' : '儲存商品'}
                          </button>
                          <button 
                            type="button"
                            onClick={() => setEditingProduct(null)}
                            className="flex-1 bg-white border border-[#E8DFD5] text-[#5A5045] py-3 rounded-full text-sm tracking-widest hover:bg-[#F4EFE6] transition-colors"
                          >
                            取消
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                  
                  {/* Product List */}
                  <div className="bg-white border border-[#E8DFD5] rounded-2xl shadow-sm overflow-x-auto">
                    <table className="w-full text-left text-sm min-w-[750px]">
                      <thead className="bg-[#F4EFE6] text-[#5A5045]">
                        <tr>
                          <th className="px-6 py-4 font-medium tracking-widest text-center w-20">排序</th>
                          <th className="px-6 py-4 font-medium tracking-widest">圖片</th>
                          <th className="px-6 py-4 font-medium tracking-widest">商品名稱</th>
                          <th className="px-6 py-4 font-medium tracking-widest">分類</th>
                          <th className="px-6 py-4 font-medium tracking-widest text-right">價格</th>
                          <th className="px-6 py-4 font-medium tracking-widest text-center">狀態</th>
                          <th className="px-6 py-4 font-medium tracking-widest text-right">操作</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E8DFD5]">
                        {isLoadingProducts ? (
                          <tr><td colSpan={7} className="px-6 py-8 text-center text-[#8A7B6B]">載入中...</td></tr>
                        ) : productsError ? (
                          <tr>
                            <td colSpan={7} className="px-6 py-8 text-center text-[#8A7B6B]">
                              <p className="text-red-500 mb-3 text-sm">{productsError}</p>
                              <button 
                                onClick={fetchProducts}
                                type="button"
                                className="text-xs bg-[#5A5045] text-white px-4 py-2 rounded-full hover:bg-[#4A4138] transition-colors font-medium tracking-widest"
                              >
                                重新整理 RETRY
                              </button>
                            </td>
                          </tr>
                        ) : products.length === 0 ? (
                          <tr><td colSpan={7} className="px-6 py-8 text-center text-[#8A7B6B]">尚無商品</td></tr>
                        ) : (
                          products.map((product, index) => (
                            <tr 
                              key={product.id} 
                              data-index={index}
                              draggable={dragEnabledIndex === index}
                              onDragStart={(e) => {
                                setDraggedIndex(index);
                                e.dataTransfer.effectAllowed = 'move';
                              }}
                              onDragEnd={handleDragEnd}
                              onDragOver={(e) => handleDragOver(e, index)}
                              className={`transition-all ${draggedIndex === index ? 'opacity-40 bg-[#F4EFE6] border-2 border-dashed border-[#5A5045]' : 'hover:bg-[#FDFBF7]'}`}
                            >
                              <td className="px-3 py-4 text-center">
                                <div className="flex items-center justify-center">
                                  {/* Drag Handle (Visible and active on both mobile and desktop) */}
                                  <button
                                    type="button"
                                    style={{ touchAction: 'none' }}
                                    onMouseDown={() => setDragEnabledIndex(index)}
                                    onMouseUp={() => setDragEnabledIndex(null)}
                                    onTouchStart={() => handleTouchStart(index)}
                                    onTouchMove={handleTouchMove}
                                    onTouchEnd={handleDragEnd}
                                    className="inline-flex cursor-grab active:cursor-grabbing text-[#8A7B6B] hover:text-[#5A5045] p-2 items-center justify-center rounded-lg hover:bg-[#F4EFE6]"
                                    title="拖拉排序"
                                  >
                                    <GripVertical className="w-5 h-5" />
                                  </button>
                                </div>
                              </td>
                              <td className="px-6 py-4">
                                <img src={product.imageUrl} alt={product.name} className="w-12 h-12 rounded object-cover" />
                              </td>
                              <td className="px-6 py-4 font-medium">{product.name}</td>
                              <td className="px-6 py-4 text-[#8A7B6B]">{product.category}</td>
                              <td className="px-6 py-4 text-right">NT$ {product.price}</td>
                              <td className="px-6 py-4 text-center">
                                <span className={`inline-block px-2 py-1 rounded text-xs ${product.inStock ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                                  {product.inStock ? '有現貨' : '售完'}
                                </span>
                              </td>
                              <td className="px-6 py-4 text-right space-x-4">
                                <button onClick={() => setEditingProduct(product)} className="text-[#8A7B6B] hover:text-[#5A5045] underline">編輯</button>
                                <button onClick={() => deleteProduct(product.id)} className="text-red-400 hover:text-red-600 underline">刪除</button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Dynamic System Diagnostic Floating Button */}
      <div className="fixed bottom-6 right-6 z-50">
        <button
          onClick={() => {
            setShowDiagnostics(true);
            runDiagnostics();
          }}
          className="flex items-center gap-2 bg-[#5A5045] text-[#FDFBF7] px-4 py-3 rounded-full shadow-lg hover:bg-[#4A4138] transition-all text-[10px] md:text-xs font-mono tracking-widest border border-[#E8DFD5] cursor-pointer"
        >
          <span className="relative flex h-2 w-2">
            <span className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${testResult?.success ? 'bg-green-400' : 'bg-red-400'}`}></span>
            <span className={`relative inline-flex rounded-full h-2 w-2 ${testResult?.success ? 'bg-green-500' : 'bg-red-500'}`}></span>
          </span>
          SYSTEM DIAGNOSTICS
        </button>
      </div>

      <AnimatePresence>
        {showDiagnostics && (
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-[#FDFBF7] border border-[#E8DFD5] w-full max-w-2xl rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh] text-[#5A5045]"
            >
              <div className="p-6 border-b border-[#E8DFD5] bg-[#F4EFE6] flex justify-between items-center">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-bold tracking-widest text-[#8A7B6B]">DEBUG CONSOLE / SYSTEM HEALTH</span>
                </div>
                <button 
                  onClick={() => setShowDiagnostics(false)}
                  className="text-[#8A7B6B] hover:text-[#5A5045] p-1 rounded-full hover:bg-[#E8DFD5] transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              
              <div className="p-6 overflow-y-auto space-y-6 flex-1 text-sm">
                {/* Connection Status Card */}
                <div className="bg-white border border-[#E8DFD5] rounded-xl p-4 space-y-3">
                  <div className="flex justify-between items-center">
                    <span className="font-medium text-[#8A7B6B]">Firebase Database Status</span>
                    {isTestingConn ? (
                      <span className="text-yellow-600 animate-pulse font-mono text-xs">TESTING...</span>
                    ) : testResult?.success ? (
                      <span className="text-green-600 font-mono text-xs font-bold bg-green-50 px-2 py-1 rounded border border-green-200">● ONLINE / CONNECTED</span>
                    ) : (
                      <span className="text-red-600 font-mono text-xs font-bold bg-red-50 px-2 py-1 rounded border border-red-200">● OFFLINE / CONNECTION ERROR</span>
                    )}
                  </div>
                  
                  {!testResult?.success && testResult?.error && (
                    <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-red-700 font-mono text-xs overflow-x-auto whitespace-pre-wrap">
                      <strong>Detailed Error:</strong><br />
                      {testResult.error}
                    </div>
                  )}

                  <div className="pt-2 text-xs text-[#8A7B6B] flex gap-2 justify-end">
                    <button
                      onClick={runDiagnostics}
                      disabled={isTestingConn}
                      className="bg-[#5A5045] text-white px-3 py-1.5 rounded-md hover:bg-[#4A4138] transition-colors disabled:opacity-50 text-[10px] tracking-widest uppercase font-mono"
                    >
                      {isTestingConn ? 'Testing...' : 'Retest Connection'}
                    </button>
                  </div>
                </div>

                {/* Configuration Specs */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 font-mono text-xs">
                  <div className="bg-[#F4EFE6] p-3 rounded-lg border border-[#E8DFD5]">
                    <span className="text-[#8A7B6B] block mb-1">Active Project ID</span>
                    <span className="font-semibold">{db.app.options.projectId || 'Unknown'}</span>
                  </div>
                  <div className="bg-[#F4EFE6] p-3 rounded-lg border border-[#E8DFD5]">
                    <span className="text-[#8A7B6B] block mb-1">Firestore Database ID</span>
                    <span className="font-semibold">{(db as any)._databaseId?.database || '(default)'}</span>
                  </div>
                  <div className="bg-[#F4EFE6] p-3 rounded-lg border border-[#E8DFD5]">
                    <span className="text-[#8A7B6B] block mb-1">Runtime Client Hostname</span>
                    <span className="font-semibold">{window.location.hostname}</span>
                  </div>
                  <div className="bg-[#F4EFE6] p-3 rounded-lg border border-[#E8DFD5]">
                    <span className="text-[#8A7B6B] block mb-1">Auth Session State</span>
                    <span className="font-semibold">{auth.currentUser ? `Admin (${auth.currentUser.email})` : 'Guest Visitor'}</span>
                  </div>
                </div>

                {/* Real-time System Initialization Log */}
                <div className="space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="font-medium text-[#8A7B6B]">System Initialization Logs</span>
                    <button
                      onClick={() => {
                        const logsText = ((window as any).__firebase_debug_logs || []).join('\n');
                        navigator.clipboard.writeText(logsText);
                        showToast('診斷日誌已複製到剪貼簿！', 'success');
                      }}
                      className="text-xs text-[#5A5045] underline hover:text-[#4A4138]"
                    >
                      Copy All Logs
                    </button>
                  </div>
                  <div className="bg-gray-900 text-green-400 p-4 rounded-xl font-mono text-xs h-48 overflow-y-auto space-y-1 select-text">
                    {((window as any).__firebase_debug_logs || []).map((log: string, idx: number) => (
                      <div key={idx} className="leading-relaxed border-b border-gray-800/50 pb-1">{log}</div>
                    ))}
                    {((window as any).__firebase_debug_logs || []).length === 0 && (
                      <div className="text-gray-500 italic">No initialization logs registered.</div>
                    )}
                  </div>
                </div>

                {/* Instructions / How to Help Us Debug */}
                <div className="bg-[#F4EFE6] border border-[#E8DFD5] rounded-xl p-4 space-y-2 text-xs leading-relaxed text-[#7A6B5C]">
                  <strong className="text-[#5A5045]">💡 如何協助我們除錯 / How to debug?</strong>
                  <ol className="list-decimal list-inside space-y-1">
                    <li>若商品無法載入（顯示「載入中」或連線錯誤），請點擊上方的<strong>「RETEST CONNECTION」</strong>。</li>
                    <li>請查看 <strong>Detailed Error</strong> 的紅色報錯訊息，並將其複製提供給我們。</li>
                    <li>點擊 <strong>Copy All Logs</strong>，並在對話中直接貼上，這將包含完整的 Firebase 初始化和載入軌跡！</li>
                  </ol>
                </div>
              </div>
              
              <div className="p-4 bg-[#F4EFE6] border-t border-[#E8DFD5] flex justify-between items-center text-xs">
                <span className="text-[#8A7B6B]">System Diagnostics Utility v1.1</span>
                <button 
                  onClick={() => {
                    setProducts(INITIAL_PRODUCTS);
                    setProductsError(null);
                    setShowDiagnostics(false);
                    showToast('已成功切換至純本地測試資料，您可以正常瀏覽所有品項。', 'success');
                  }}
                  className="bg-white hover:bg-gray-50 border border-[#E8DFD5] px-3 py-1.5 rounded text-[#5A5045] font-medium cursor-pointer"
                >
                  切換至「純本地測試資料」
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 50, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.95 }}
            className="fixed bottom-6 right-6 z-[9999] bg-[#5A5045] text-[#FDFBF7] px-6 py-4 rounded-xl shadow-2xl border border-[#E8DFD5]/20 flex items-center gap-3 min-w-[280px] max-w-sm backdrop-blur-md"
          >
            {toast.type === 'success' && <Check className="w-5 h-5 text-green-400 shrink-0" />}
            {toast.type === 'error' && <X className="w-5 h-5 text-red-400 shrink-0" />}
            <span className="text-sm font-medium leading-relaxed">{toast.message}</span>
            <button onClick={() => setToast(null)} className="text-[#8A7B6B] hover:text-[#FDFBF7] ml-auto shrink-0 p-1 rounded-full hover:bg-white/10 transition-colors">
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

