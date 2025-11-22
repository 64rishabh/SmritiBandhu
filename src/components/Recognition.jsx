import React, { useEffect, useRef, useState } from 'react';
import * as faceapi from 'face-api.js';
import '../App.css'; // Assuming you put the CSS here or in a separate module

const Recognition = () => {
  const videoRef = useRef();
  const canvasRef = useRef();
  const [modelsLoaded, setModelsLoaded] = useState(false);
  const [captureVideo, setCaptureVideo] = useState(false);

  const videoHeight = 480;
  const videoWidth = 640;

  // 1. CONFIGURATION: List your custom "Database" names here
  // These must match your folder names in public/labeled_images
  const labels = ['rishabh', 'abhinab']; 

  // bundler-safe base URL (works for Vite/CRA or plain root)
  const baseUrl = (typeof process !== 'undefined' && process.env && process.env.PUBLIC_URL)
    ? process.env.PUBLIC_URL + '/'
    : (import.meta?.env?.BASE_URL ?? '/');

  useEffect(() => {
    const loadModels = async () => {
      const MODEL_URL = `${baseUrl}models`;
      Promise.all([
        faceapi.nets.ssdMobilenetv1.loadFromUri(MODEL_URL),
        faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
        faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL)
      ]).then(() => {
        setModelsLoaded(true);
        startVideo();
      }).catch(err => {
        console.error('Model load error:', err);
      });
    };
    loadModels();
  }, []);

  const startVideo = async () => {
    setCaptureVideo(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 300 } });
      const video = videoRef.current;
      video.srcObject = stream;
      try {
        await video.play();
      } catch (err) {
        // Ignore expected AbortError when a new load starts; log others.
        if (err?.name !== 'AbortError') console.error('Video play error:', err);
      }
    } catch (err) {
      console.error("error:", err);
    }
  };

  // 2. LOAD IMAGES FUNCTION
  // This reads your static files in public/labeled_images
  const loadLabeledImages = async () => {
    return Promise.all(
      labels.map(async label => {
        const descriptions = [];
        for (let i = 1; i <= 2; i++) {
          const url = `${baseUrl}labeled_images/${label}/${i}.jpg`;
          try {
            const res = await fetch(url);
            if (!res.ok) {
              console.error('Image fetch failed (status):', res.status, url);
              continue;
            }
            const contentType = res.headers.get('content-type') || '';
            if (!contentType.startsWith('image/')) {
              console.error('Image load failed: expected image/* but got', contentType, 'for url:', url);
              continue;
            }
            const blob = await res.blob();
            const objectUrl = URL.createObjectURL(blob);
            const imgEl = new Image();
            imgEl.src = objectUrl;
            await new Promise((resolve, reject) => {
              imgEl.onload = resolve;
              imgEl.onerror = reject;
            });
            URL.revokeObjectURL(objectUrl);

            const detection = await faceapi.detectSingleFace(imgEl).withFaceLandmarks().withFaceDescriptor();
            if (detection) descriptions.push(detection.descriptor);
          } catch (err) {
            console.error('Image load failed:', err, url);
          }
        }
        return new faceapi.LabeledFaceDescriptors(label, descriptions);
      })
    );
  };

  const handleVideoOnPlay = async () => {
    // Wait for video to actually play to avoid size mismatch
    if (!videoRef.current) return;

    // Load the Reference Data
    const labeledFaceDescriptors = await loadLabeledImages();
    const faceMatcher = new faceapi.FaceMatcher(labeledFaceDescriptors, 0.6);

    // Prepare Canvas
    const canvas = canvasRef.current;
    const displaySize = { width: videoWidth, height: videoHeight };
    faceapi.matchDimensions(canvas, displaySize);

    // Detection Loop
    setInterval(async () => {
      if (videoRef.current && canvasRef.current) {
        const detections = await faceapi.detectAllFaces(videoRef.current, new faceapi.SsdMobilenetv1Options())
          .withFaceLandmarks()
          .withFaceDescriptors();

        const resizedDetections = faceapi.resizeResults(detections, displaySize);

        // Clear previous drawing
        canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);

        // Match
        const results = resizedDetections.map(d => faceMatcher.findBestMatch(d.descriptor));

        // Draw
        results.forEach((result, i) => {
          const box = resizedDetections[i].detection.box;
          const drawBox = new faceapi.draw.DrawBox(box, { label: result.toString() });
          drawBox.draw(canvas);
        });
      }
    }, 100);
  };

  return (
    <div>
      <h2>Face Recognition Page</h2>
      
      <div style={{ display: 'flex', justifyContent: 'center', padding: '10px' }}>
        {
          captureVideo && modelsLoaded ?
            <button onClick={() => {}} style={{ cursor: 'pointer', backgroundColor: 'green', color: 'white' }}>
              System Active
            </button>
            :
            <div>Loading Models...</div>
        }
      </div>

      <div className="video-container">
        <video 
          ref={videoRef} 
          height={videoHeight} 
          width={videoWidth} 
          onPlay={handleVideoOnPlay} 
          muted // Important for auto-play policies
        />
        <canvas ref={canvasRef} className="overlay" />
      </div>
    </div>
  );
}

export default Recognition;