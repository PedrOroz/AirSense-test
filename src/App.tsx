import { Route, Routes } from 'react-router-dom'
import { AppShell } from './components/AppShell/AppShell'
import { AlertProvider } from './context/AlertContext'
import { ChatProvider } from './context/ChatContext'
import { SensorProvider } from './context/SensorContext'
import { AboutView } from './views/About/AboutView'
import { AlertsView } from './views/Alerts/AlertsView'
import { AnalysisView } from './views/Analysis/AnalysisView'
import { AssistantView } from './views/Assistant/AssistantView'
import { DashboardView } from './views/Dashboard/DashboardView'
import { KnowledgeCenterView } from './views/KnowledgeCenter/KnowledgeCenterView'
import { NotFoundView } from './views/NotFound/NotFoundView'

export default function App() {
  return (
    <SensorProvider>
      <AlertProvider>
        <ChatProvider>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/" element={<DashboardView />} />
              <Route path="/analysis" element={<AnalysisView />} />
              <Route path="/alerts" element={<AlertsView />} />
              <Route path="/assistant" element={<AssistantView />} />
              <Route path="/knowledge" element={<KnowledgeCenterView />} />
              <Route path="/about" element={<AboutView />} />
              <Route path="*" element={<NotFoundView />} />
            </Route>
          </Routes>
        </ChatProvider>
      </AlertProvider>
    </SensorProvider>
  )
}
