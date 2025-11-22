import React from 'react';
import { BrowserRouter as Router, Route, Routes } from 'react-router-dom';
import Recognition from './components/Recognition';

function App() {
  return (
    <Router>
      <Routes>
        <Route path="/" element={<div>hithere</div>} />
        <Route path="/recognize" element={<Recognition />} />
      </Routes>
    </Router>
  );
}

export default App;