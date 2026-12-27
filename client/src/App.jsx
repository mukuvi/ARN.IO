import "./App.css";
import { Routes, Route } from "react-router-dom";
import Home from "./Pages/Home";
import Authenticate from "./Pages/Authenticate";
import Dashboard from "./Pages/Dashboard";
import Profile from "./Pages/Profile";
import Admin from "./Pages/Admin";
import NotFound from "./Pages/NotFound";
import Privacy from "./Pages/Privacy";
import Terms from "./Pages/Terms";
import { ToastProvider } from "./Components/Toast";

export default function App() {
  return (
    <ToastProvider>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/login" element={<Authenticate />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/profile" element={<Profile />} />
        <Route path="/mukuvi" element={<Admin />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </ToastProvider>
  );
}
