/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { ShoppingBag, Search, Menu, X, ChevronRight, Check, User as UserIcon, Upload, ArrowUp, ArrowDown, GripVertical } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { auth, db, handleFirestoreError, OperationType, testConnection } from './firebase';
import { collection, doc, setDoc, getDoc, serverTimestamp, getDocs, deleteDoc } from 'firebase/firestore';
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

  useEffect(() => {
    testConnection();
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
    try {
      const querySnapshot = await getDocs(collection(db, 'products'));
      if (querySnapshot.empty) {
        await Promise.all(INITIAL_PRODUCTS.map(p => setDoc(doc(db, 'products', p.id), p)));
        setProducts(INITIAL_PRODUCTS);
      } else {
        let fetchedProducts = querySnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Product));
        fetchedProducts.sort((a, b) => (a.order ?? 9999) - (b.order ?? 9999));
        fetchedProducts = fetchedProducts.map((p, i) => ({ ...p, order: p.order !== undefined ? p.order : i }));
        setProducts(fetchedProducts);
      }
    } catch (error) {
      console.error("Error fetching products:", error);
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
      alert('請選擇圖片檔案');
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
    try {
      const response = await fetch('/api/admin/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ password: adminPasswordInput }),
      });
      const data = await response.json();
      if (data.success) {
        setAdminTabStatus('unlocked');
        setAdminPasswordInput('');
      } else {
        alert(data.message || '密碼錯誤');
      }
    } catch (error) {
      console.error('Login error:', error);
      alert('無法連線到伺服器');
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
        name: editingProduct.name || '',
        description: editingProduct.description || '',
        price: Number(editingProduct.price) || 0,
        category: editingProduct.category || 'Seasonal',
        imageUrl: editingProduct.imageUrl || '',
        inStock: editingProduct.inStock ?? true,
        order: isNew ? products.length : (editingProduct.order ?? 0)
      };
      if (isNew) {
        productData.createdAt = serverTimestamp();
      }
      await setDoc(doc(db, 'products', productId), productData, { merge: true });
      alert(isNew ? '商品已新增' : '商品已更新');
      setEditingProduct(null);
      fetchProducts();
    } catch (error) {
      console.error("Error saving product:", error);
      alert('儲存失敗');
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

  const moveProduct = async (index: number, direction: 'up' | 'down') => {
    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === products.length - 1) return;

    const newProducts = [...products];
    const targetIndex = direction === 'up' ? index - 1 : index + 1;

    const currentProduct = newProducts[index];
    const targetProduct = newProducts[targetIndex];

    const currentOrder = currentProduct.order ?? index;
    const targetOrder = targetProduct.order ?? targetIndex;

    currentProduct.order = targetOrder;
    targetProduct.order = currentOrder;

    newProducts[index] = targetProduct;
    newProducts[targetIndex] = currentProduct;

    setProducts(newProducts);

    try {
      await setDoc(doc(db, 'products', currentProduct.id), { order: currentProduct.order }, { merge: true });
      await setDoc(doc(db, 'products', targetProduct.id), { order: targetProduct.order }, { merge: true });
    } catch (error) {
      console.error("Error updating order:", error);
      fetchProducts();
    }
  };

  const deleteProduct = async (productId: string) => {
    if (!window.confirm('確定要刪除此商品嗎？')) return;
    try {
      await deleteDoc(doc(db, 'products', productId));
      alert('商品已刪除');
      fetchProducts();
    } catch (error) {
      console.error("Error deleting product:", error);
      alert('刪除失敗');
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
        ...userProfile,
        updatedAt: serverTimestamp()
      });
      alert('會員資料已更新');
    } catch (error) {
      console.error("Failed to update profile", error);
      alert('更新失敗');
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
      alert('訂單建立失敗，請稍後再試。');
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
                  <div className="bg-white border border-[#E8DFD5] rounded-2xl shadow-sm overflow-hidden">
                    <table className="w-full text-left text-sm">
                      <thead className="bg-[#F4EFE6] text-[#5A5045]">
                        <tr>
                          <th className="px-6 py-4 font-medium tracking-widest text-center w-16">排序</th>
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
                        ) : products.length === 0 ? (
                          <tr><td colSpan={7} className="px-6 py-8 text-center text-[#8A7B6B]">尚無商品</td></tr>
                        ) : (
                          products.map((product, index) => (
                            <tr 
                              key={product.id} 
                              draggable={dragEnabledIndex === index}
                              onDragStart={(e) => {
                                setDraggedIndex(index);
                                e.dataTransfer.effectAllowed = 'move';
                              }}
                              onDragEnd={handleDragEnd}
                              onDragOver={(e) => handleDragOver(e, index)}
                              className={`transition-all ${draggedIndex === index ? 'opacity-40 bg-[#F4EFE6] border-2 border-dashed border-[#5A5045]' : 'hover:bg-[#FDFBF7]'}`}
                            >
                              <td className="px-6 py-4 text-center">
                                <button
                                  type="button"
                                  onMouseDown={() => setDragEnabledIndex(index)}
                                  onMouseUp={() => setDragEnabledIndex(null)}
                                  onTouchStart={() => setDragEnabledIndex(index)}
                                  onTouchEnd={() => setDragEnabledIndex(null)}
                                  className="cursor-grab active:cursor-grabbing text-[#8A7B6B] hover:text-[#5A5045] p-2 inline-flex items-center justify-center rounded-lg hover:bg-[#F4EFE6]"
                                  title="拖拉排序"
                                >
                                  <GripVertical className="w-5 h-5" />
                                </button>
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
    </div>
  );
}

