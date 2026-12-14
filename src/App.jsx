import { BrowserRouter, Routes, Route } from "react-router-dom";
import NavBar from "./components/NavBar";
import MobileTabBar from "./components/MobileTabBar";
import Footer from "./components/Footer";
import GlobalStyles from "./components/GlobalStyles";
import HomePage from "./pages/HomePage";
import ProductsPage from "./pages/ProductsPage";
import BookingPage from "./pages/BookingPage";
import RecommendationPage from "./pages/RecommendationPage";
import AccountPage from "./pages/AccountPage";
import ResetPasswordPage from "./pages/ResetPasswordPage";
import PaymentCompletePage from "./pages/PaymentCompletePage";
import CheckoutPage from "./pages/CheckoutPage";
import ProfilePage from "./pages/ProfilePage";
import AdminPage from "./pages/AdminPage";
import ProductDetailPage from "./pages/ProductDetailPage";
import ShopProvider from "./shop/ShopProvider";
import CatalogProvider from "./data/CatalogProvider";
import AuthProvider from "./auth/AuthProvider";
import { useAuth } from "./auth/AuthContext";
import OfflineBanner from "./components/OfflineBanner";
import { T } from "./theme";
import { useNavTrail } from "./navTrail";

// Remembers the page at each history step (for the product page's Back button)
function NavTrail() {
  useNavTrail();
  return null;
}

export default function App() {
  return (
    <BrowserRouter>
      <NavTrail />
      <div
        className="ui-root"
        style={{
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          fontFamily: "system-ui, -apple-system, sans-serif",
          color: T.text,
          background: T.subtle,
        }}
      >
        {/* Signed-in account → live product catalogue (MySQL via the API) → cart / checkout */}
        <AuthProvider>
          <CatalogProvider>
            <ShopForAccount>
              <NavBar />
              <OfflineBanner />
              <main style={{ flex: 1 }}>
                <Routes>
                  <Route path="/" element={<HomePage />} />
                  <Route path="/products" element={<ProductsPage />} />
                  <Route path="/products/:sku" element={<ProductDetailPage />} />
                  <Route path="/booking" element={<BookingPage />} />
                  <Route path="/recommendation" element={<RecommendationPage />} />
                  <Route path="/account" element={<AccountPage />} />
                  <Route path="/reset-password" element={<ResetPasswordPage />} />
                  <Route path="/checkout" element={<CheckoutPage />} />
                  <Route path="/payment-complete" element={<PaymentCompletePage />} />
                  <Route path="/profile" element={<ProfilePage />} />
                  <Route path="/admin" element={<AdminPage />} />
                </Routes>
              </main>
              <Footer />
              <MobileTabBar />
            </ShopForAccount>
          </CatalogProvider>
        </AuthProvider>
        <GlobalStyles />
      </div>
    </BrowserRouter>
  );
}

// A fresh cart for every signed-in account (the key remounts ShopProvider when the account changes)
function ShopForAccount({ children }) {
  const { user } = useAuth();
  return <ShopProvider key={user?.id ?? "guest"}>{children}</ShopProvider>;
}
