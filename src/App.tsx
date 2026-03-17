import { useState } from 'react'
import SolarSystemScene from './components/SolarSystemScene'
import ApolloIntro from './components/ApolloIntro'

export default function App() {
  const [sceneReady,  setSceneReady]  = useState(false)
  const [introDone,   setIntroDone]   = useState(false)
  const [flyIn,       setFlyIn]       = useState(false)
  const [loadStatus,  setLoadStatus]  = useState('Initializing scene…')

  function handleIntroDone() {
    setIntroDone(true)
    setFlyIn(true)
  }

  return (
    <>
      <SolarSystemScene onReady={() => setSceneReady(true)} onStatus={setLoadStatus} flyIn={flyIn} />
      {!introDone && (
        <ApolloIntro sceneReady={sceneReady} loadStatus={loadStatus} onDone={handleIntroDone} />
      )}
    </>
  )
}
