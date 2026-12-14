import { BrowserRouter, Routes, Route, useLocation, useNavigate } from 'react-router-dom';

import Header from './Components/Header';
import Footer from './Components/Footer';
import MobileBottomNav from './Components/MobileBottomNav';
import ScrollToTop from './Components/ScrollToTop';
import ProtectedRoute from './Components/ProtectedRoute';
import ErrorBoundary from './Components/ErrorBoundary';
import Home from './Pages/HOME/Home';
import AuthProvider from './Context/AuthContext';
import CartProvider from './Context/CartContext';
import WishlistProvider from './Context/WishlistContext';
import Cart from './Pages/CART/Cart';
import Checkout from './Pages/CHECKOUT/Checkout';
import OrderSuccess from './Pages/ORDER-SUCCESS/OrderSuccess';
import MyOrders from './Pages/MY-ORDERS/MyOrders';
import OrderDetails from './Pages/ORDER-DETAILS/OrderDetails';
import Profile from './Pages/PROFILE/Profile';
import Login from './Pages/LOGIN/Login';
import Signup from './Pages/SIGNUP/Signup';
import ForgotPassword from './Pages/FORGOT-PASSWORD/ForgotPassword';
import ResetPassword from './Pages/RESET-PASSWORD/ResetPassword';
import Men from './Pages/MEN/Men';
import Women from './Pages/WOMEN/Women';
import Shoes from './Pages/SHOES/Shoes';
import Accessories from './Pages/ACCESSORIES/Accessories';
import Contact from './Pages/CONTACT/Contact';
import Products from './Pages/Products';
import Productdetails from './Pages/Productdetails';
import Wishlist from './Pages/WISHLIST/Wishlist';
import NotFound from './Pages/NOT-FOUND/NotFound';

const AppShell = () => {
    const location = useLocation();
    const navigate = useNavigate();

    return (
        <>
            <a href="#main-content" className="skip-to-content">
                Skip to main content
            </a>

            <Header />

            <main id="main-content" tabIndex={-1}>
                <ErrorBoundary
                    resetKey={location.key}
                    onGoHome={() => navigate('/')}
                >
                    <Routes>
                        <Route path="/" element={<Home />} />
                        <Route path="/cart" element={<Cart />} />
                        <Route
                            path="/checkout"
                            element={
                                <ProtectedRoute>
                                    <Checkout />
                                </ProtectedRoute>
                            }
                        />
                        <Route
                            path="/order-success"
                            element={
                                <ProtectedRoute>
                                    <OrderSuccess />
                                </ProtectedRoute>
                            }
                        />
                        <Route
                            path="/order-success/:id"
                            element={
                                <ProtectedRoute>
                                    <OrderSuccess />
                                </ProtectedRoute>
                            }
                        />
                        <Route
                            path="/profile"
                            element={
                                <ProtectedRoute>
                                    <Profile />
                                </ProtectedRoute>
                            }
                        />
                        <Route
                            path="/my-orders"
                            element={
                                <ProtectedRoute>
                                    <MyOrders />
                                </ProtectedRoute>
                            }
                        />
                        <Route
                            path="/my-orders/:id"
                            element={
                                <ProtectedRoute>
                                    <OrderDetails />
                                </ProtectedRoute>
                            }
                        />
                        <Route path="/login" element={<Login />} />
                        <Route path="/signup" element={<Signup />} />
                        <Route path="/forgot-password" element={<ForgotPassword />} />
                        <Route path="/reset-password" element={<ResetPassword />} />
                        <Route path="/men" element={<Men />} />
                        <Route path="/women" element={<Women />} />
                        <Route path='/shoes' element={<Shoes/>}/>
                        {/* <Route path="/footwear" element={<Footwear />} /> */}
                        <Route path="/accessories" element={<Accessories />} />
                        <Route path="/contact" element={<Contact />} />
                        <Route path="/products" element={<Products />} />
                        <Route path="/wishlist" element={<Wishlist />} />
                        <Route path="/product/:id" element={<Productdetails />} />
                        <Route path="*" element={<NotFound />} />
                    </Routes>
                </ErrorBoundary>
            </main>

            <Footer />

            <MobileBottomNav />
        </>
    );
};

const App = () => {
    return (
        <BrowserRouter>

            <ScrollToTop />

            <AuthProvider>
                <CartProvider>
                    <WishlistProvider>
                        <AppShell />
                    </WishlistProvider>
                </CartProvider>
            </AuthProvider>

        </BrowserRouter>
    );
};

export default App;
