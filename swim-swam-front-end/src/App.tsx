import './App.css'
import CreateAndEditCompetition from './pages/CreateAndEditCompetition'
import AdminCompetitionResults from './pages/AdminCompetitionResults'
import {Alert} from './components/ui/alert'
import HomePage from './pages/homePage'
import EnterCompetition from './pages/EnterCompetition'
import SignIn from './pages/SignIn'
import SignUp from './pages/SignUp'
import SignInWithPassword from './pages/SignInWithPassword'
import UserPage from './pages/UserPage'
import CompetitionPage from './pages/CompetitionPage'
import SearchCompetitions from './pages/SearchCompetitions'
import InactivityManager from './components/InactivityManager'
import RequireAuth from './components/RequireAuth'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'

function App() {

  return (
    <BrowserRouter>
      <Alert/>
      <InactivityManager />
      <Routes>
        <Route path='/' element={<HomePage />} />
        <Route path='/search-competitions' element={<SearchCompetitions />} />
        <Route path='/enterCompetition/:competitionId' element={<RequireAuth><EnterCompetition /></RequireAuth>} />
        <Route path='/enterCompetition' element={<RequireAuth><EnterCompetition /></RequireAuth>} />
        <Route path='/sign-in' element={<SignIn />} />
        <Route path='/sign-in/password' element={<SignInWithPassword />} />
        <Route path='/sign-up' element={<SignUp />} />
        <Route path='/user-settings' element={<UserPage />} />
        <Route path='/competitions/:competitionId' element={<CompetitionPage />} />
        <Route path='/competitions/:competitionId/entries/:entryId' element={<CompetitionPage />} />
        <Route path='/adminPage' element={<RequireAuth><CreateAndEditCompetition /></RequireAuth>} />
        <Route path='/adminPage/results/:competitionId' element={<RequireAuth><AdminCompetitionResults /></RequireAuth>} />
        <Route path='*' element={<Navigate to='/' replace />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
