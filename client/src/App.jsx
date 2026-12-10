import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth } from './context/AuthContext'
import { Spinner } from './components/ui'
import AppLayout from './layouts/AppLayout'
import AuthLayout from './layouts/AuthLayout'

const Landing = lazy(() => import('./pages/Landing'))
const NotFound = lazy(() => import('./pages/NotFound'))
const Login = lazy(() => import('./pages/auth/Login'))
const Register = lazy(() => import('./pages/auth/Register'))
const ForgotPassword = lazy(() => import('./pages/auth/ForgotPassword'))
const ResetPassword = lazy(() => import('./pages/auth/ResetPassword'))

const Dashboard = lazy(() => import('./pages/app/Dashboard'))
const Onboarding = lazy(() => import('./pages/app/Onboarding'))
const Inventory = lazy(() => import('./pages/app/Inventory'))
const Scan = lazy(() => import('./pages/app/Scan'))
const Recipes = lazy(() => import('./pages/app/Recipes'))
const RecipeDetail = lazy(() => import('./pages/app/RecipeDetail'))
const RecipeGenerator = lazy(() => import('./pages/app/RecipeGenerator'))
const DishToRecipe = lazy(() => import('./pages/app/DishToRecipe'))
const Planner = lazy(() => import('./pages/app/Planner'))
const Grocery = lazy(() => import('./pages/app/Grocery'))
const Waste = lazy(() => import('./pages/app/Waste'))
const Nutrition = lazy(() => import('./pages/app/Nutrition'))
const Analytics = lazy(() => import('./pages/app/Analytics'))
const Assistant = lazy(() => import('./pages/app/Assistant'))
const Notifications = lazy(() => import('./pages/app/Notifications'))
const Settings = lazy(() => import('./pages/app/Settings'))
const Prices = lazy(() => import('./pages/app/Prices'))

export function PageLoader() {
  return <div className="grid min-h-[50vh] place-items-center"><Spinner className="size-7 text-brand" /></div>
}

function ProtectedRoute({ children }) {
  const { status } = useAuth()
  const location = useLocation()
  if (status === 'loading') return <div className="grid min-h-screen place-items-center bg-bg"><Spinner className="size-8 text-brand" /></div>
  if (status !== 'authed') return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  return children
}

function GuestRoute({ children }) {
  const { status } = useAuth()
  if (status === 'loading') return <div className="grid min-h-screen place-items-center bg-bg"><Spinner className="size-8 text-brand" /></div>
  if (status === 'authed') return <Navigate to="/app" replace />
  return children
}

export default function App() {
  return (
    <Suspense fallback={<div className="grid min-h-screen place-items-center bg-bg"><Spinner className="size-8 text-brand" /></div>}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route element={<GuestRoute><AuthLayout /></GuestRoute>}>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
        </Route>
        {/* reset link must work whether or not a session exists */}
        <Route element={<AuthLayout />}>
          <Route path="/reset-password" element={<ResetPassword />} />
        </Route>
        <Route path="/app" element={<ProtectedRoute><AppLayout /></ProtectedRoute>}>
          <Route index element={<Dashboard />} />
          <Route path="welcome" element={<Onboarding />} />
          <Route path="inventory" element={<Inventory />} />
          <Route path="scan" element={<Scan />} />
          <Route path="recipes" element={<Recipes />} />
          <Route path="recipes/generate" element={<RecipeGenerator />} />
          <Route path="recipes/from-photo" element={<DishToRecipe />} />
          <Route path="recipes/:id" element={<RecipeDetail />} />
          <Route path="planner" element={<Planner />} />
          <Route path="planner/:id" element={<Planner />} />
          <Route path="grocery" element={<Grocery />} />
          <Route path="grocery/:id" element={<Grocery />} />
          <Route path="waste" element={<Waste />} />
          <Route path="nutrition" element={<Nutrition />} />
          <Route path="analytics" element={<Analytics />} />
          <Route path="assistant" element={<Assistant />} />
          <Route path="notifications" element={<Notifications />} />
          <Route path="settings" element={<Settings />} />
          <Route path="settings/prices" element={<Prices />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  )
}
