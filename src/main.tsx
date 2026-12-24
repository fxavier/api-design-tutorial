import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, Route, Routes } from 'react-router'
import './index.css'
import { Shell } from './components/Shell.tsx'
import Home from './pages/Home.tsx'
import ModulePage from './pages/ModulePage.tsx'
import Lab from './pages/Lab.tsx'
import Exercises from './pages/Exercises.tsx'
import Glossary from './pages/Glossary.tsx'
import { NotFound } from './pages/NotFound.tsx'

// Hash routing keeps every deep link working from a file on disk or any static host.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <Shell>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/m/:slug" element={<ModulePage />} />
          <Route path="/lab/:id" element={<Lab />} />
          <Route path="/exercises" element={<Exercises />} />
          <Route path="/glossary" element={<Glossary />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Shell>
    </HashRouter>
  </StrictMode>,
)
