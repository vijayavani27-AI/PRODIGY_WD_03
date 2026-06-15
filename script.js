document.addEventListener('DOMContentLoaded', () => {

  /* ==========================================================================
     DOM ELEMENTS
     ========================================================================== */
  const boardEl = document.getElementById('board');
  const cells = document.querySelectorAll('.grid-cell');
  
  const scoreP1 = document.getElementById('score-p1');
  const scoreP2 = document.getElementById('score-p2');
  const scoreTies = document.getElementById('score-ties');
  
  const p1Card = document.querySelector('.player-x-card');
  const p2Card = document.querySelector('.player-o-card');
  const p1Label = document.getElementById('p1-label');
  const p2Label = document.getElementById('p2-label');
  
  const modeBtns = document.querySelectorAll('.mode-btn');
  const diffBtns = document.querySelectorAll('.diff-btn');
  const aiDifficultyContainer = document.getElementById('ai-difficulty-container');
  
  const btnResetBoard = document.getElementById('btn-reset-board');
  const btnResetScores = document.getElementById('btn-reset-scores');
  const audioToggle = document.getElementById('audio-toggle');
  
  const resultModal = document.getElementById('result-modal');
  const resultTitle = document.getElementById('modal-result-title');
  const resultSubtitle = document.getElementById('modal-result-subtitle');
  const resultBannerIcon = document.getElementById('modal-banner-icon');
  const btnPlayAgain = document.getElementById('btn-play-again');
  
  const strikeSvg = document.getElementById('strike-svg');
  const strikeLine = document.getElementById('strike-line');

  /* ==========================================================================
     STATE CONFIGURATION
     ========================================================================== */
  let board = ['', '', '', '', '', '', '', '', ''];
  let gameActive = true;
  let currentPlayer = 'X'; // Human P1 is X
  let gameMode = 'pvp'; // 'pvp' or 'ai'
  let aiDifficulty = 'easy'; // 'easy' or 'unbeatable'
  
  let scores = {
    p1: 0,
    p2: 0,
    ties: 0
  };

  let soundEnabled = true;
  let audioCtx = null;

  // Winning combinations matching grid cell indices
  const winningConditions = [
    [0, 1, 2], // Row 1
    [3, 4, 5], // Row 2
    [6, 7, 8], // Row 3
    [0, 3, 6], // Col 1
    [1, 4, 7], // Col 2
    [2, 5, 8], // Col 3
    [0, 4, 8], // Diagonal 1
    [2, 4, 6]  // Diagonal 2
  ];

  /* ==========================================================================
     LOCAL STORAGE & SCORE RECOVERY
     ========================================================================== */
  function loadScores() {
    const savedScores = localStorage.getItem('cybergrid_scores');
    if (savedScores) {
      scores = JSON.parse(savedScores);
      updateScoreboardUI();
    }
  }

  function saveScores() {
    localStorage.setItem('cybergrid_scores', JSON.stringify(scores));
  }

  function updateScoreboardUI() {
    scoreP1.textContent = scores.p1;
    scoreP2.textContent = scores.p2;
    scoreTies.textContent = scores.ties;
  }

  /* ==========================================================================
     WEB AUDIO API SYNTHESIZER
     ========================================================================== */
  function initAudio() {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
  }

  function playSound(freq, type = 'sine', duration = 0.1, delay = 0) {
    if (!soundEnabled) return;
    initAudio();
    
    // Resume context if suspended (browser security autoplay blocks)
    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }

    setTimeout(() => {
      try {
        const osc = audioCtx.createOscillator();
        const gainNode = audioCtx.createGain();
        
        osc.connect(gainNode);
        gainNode.connect(audioCtx.destination);
        
        osc.type = type;
        osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
        
        gainNode.gain.setValueAtTime(0.15, audioCtx.currentTime);
        // Soft exponential release to avoid pop/clicks
        gainNode.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
        
        osc.start(audioCtx.currentTime);
        osc.stop(audioCtx.currentTime + duration);
      } catch (err) {
        console.warn('Audio Context failed to emit node:', err);
      }
    }, delay * 1000);
  }

  function playMoveSound() {
    // Play a sci-fi cyber click chord
    if (currentPlayer === 'X') {
      playSound(380, 'triangle', 0.08);
    } else {
      playSound(290, 'triangle', 0.08);
    }
  }

  function playVictorySound() {
    // Play a neat synthesized major arpeggio
    playSound(261.63, 'sine', 0.2, 0);   // C4
    playSound(329.63, 'sine', 0.2, 0.1); // E4
    playSound(392.00, 'sine', 0.2, 0.2); // G4
    playSound(523.25, 'sine', 0.4, 0.3); // C5
  }

  function playTieSound() {
    // Play a futuristic warning dual flat beep
    playSound(180, 'sine', 0.15, 0);
    playSound(140, 'sine', 0.25, 0.1);
  }

  /* ==========================================================================
     CORE GAME LOGIC
     ========================================================================== */
  function handleCellClick(e) {
    const cell = e.target;
    const cellIndex = parseInt(cell.getAttribute('data-index'));

    if (board[cellIndex] !== '' || !gameActive) return;

    makeMove(cellIndex, currentPlayer);

    // If game ended, stop turn cycles
    if (!gameActive) return;

    // Shift turns
    switchTurn();

    // Trigger AI move if VS AI mode active
    if (gameMode === 'ai' && currentPlayer === 'O') {
      gameActive = false; // Temporarily lock interaction during thinking delay
      setTimeout(() => {
        gameActive = true;
        makeAIMove();
      }, 550); // Small delay to feel human-like
    }
  }

  function makeMove(index, player) {
    board[index] = player;
    
    // Update cell UI
    const cell = cells[index];
    cell.classList.add(player.toLowerCase());
    
    playMoveSound();
    checkResult();
  }

  function switchTurn() {
    currentPlayer = currentPlayer === 'X' ? 'O' : 'X';
    boardEl.setAttribute('data-turn', currentPlayer.toLowerCase());
    
    // Toggle active classes on cards
    if (currentPlayer === 'X') {
      p1Card.classList.add('active-turn');
      p2Card.classList.remove('active-turn');
    } else {
      p2Card.classList.add('active-turn');
      p1Card.classList.remove('active-turn');
    }
  }

  /* ==========================================================================
     VICTORY & TIE EVALUATION
     ========================================================================== */
  function checkResult() {
    let roundWon = false;
    let winningCombination = null;

    for (let i = 0; i < winningConditions.length; i++) {
      const winCondition = winningConditions[i];
      let a = board[winCondition[0]];
      let b = board[winCondition[1]];
      let c = board[winCondition[2]];

      if (a === '' || b === '' || c === '') {
        continue;
      }
      
      if (a === b && b === c) {
        roundWon = true;
        winningCombination = winCondition;
        break;
      }
    }

    if (roundWon) {
      gameActive = false;
      handleWin(winningCombination);
      return;
    }

    // Check for Tie
    const roundDraw = !board.includes('');
    if (roundDraw) {
      gameActive = false;
      handleDraw();
    }
  }

  function handleWin(combo) {
    // Score updates
    const winner = board[combo[0]];
    if (winner === 'X') {
      scores.p1++;
    } else {
      scores.p2++;
    }
    saveScores();
    updateScoreboardUI();

    // Highlight winning cell boxes
    combo.forEach(idx => {
      cells[idx].classList.add('winner');
    });

    // Draw Vector Line
    drawStrikeLine(combo);

    // Audio cues
    playVictorySound();

    // Open outcome dialogue after delay
    setTimeout(() => {
      const winnerName = (gameMode === 'ai' && winner === 'O') ? 'AI' : `Player ${winner}`;
      resultTitle.textContent = `${winnerName} Wins!`;
      resultSubtitle.textContent = `Victory logged in the grid matrix system.`;
      
      // Select appropriate icon color
      resultBannerIcon.innerHTML = `<i class="fa-solid fa-trophy winner-icon" style="color: ${winner === 'X' ? 'var(--color-neon-cyan)' : 'var(--color-neon-pink)'}"></i>`;
      resultModal.classList.remove('hidden');
    }, 1100);
  }

  function handleDraw() {
    scores.ties++;
    saveScores();
    updateScoreboardUI();
    
    playTieSound();

    setTimeout(() => {
      resultTitle.textContent = `It's a Tie!`;
      resultSubtitle.textContent = `Both neural pipelines balanced. No victory recorded.`;
      resultBannerIcon.innerHTML = `<i class="fa-solid fa-scale-balanced winner-icon" style="color: var(--color-tie)"></i>`;
      resultModal.classList.remove('hidden');
    }, 1100);
  }

  /* ==========================================================================
     WINNING VECTOR COORDINATE CALCULATION (SVG LINE)
     ========================================================================== */
  function drawStrikeLine(combo) {
    const firstCell = cells[combo[0]];
    const lastCell = cells[combo[2]];

    const boardRect = boardEl.getBoundingClientRect();
    const startRect = firstCell.getBoundingClientRect();
    const endRect = lastCell.getBoundingClientRect();

    // Calculate grid center coordinate points relative to the parent board container
    const x1 = startRect.left - boardRect.left + startRect.width / 2;
    const y1 = startRect.top - boardRect.top + startRect.height / 2;
    const x2 = endRect.left - boardRect.left + endRect.width / 2;
    const y2 = endRect.top - boardRect.top + endRect.height / 2;

    // Apply color based on the winner marker
    const winnerMarker = board[combo[0]];
    const lineColor = winnerMarker === 'X' ? 'var(--color-neon-cyan)' : 'var(--color-neon-pink)';
    strikeLine.setAttribute('stroke', lineColor);
    strikeLine.style.filter = `drop-shadow(0 0 8px ${lineColor})`;

    strikeLine.setAttribute('x1', x1);
    strikeLine.setAttribute('y1', y1);
    strikeLine.setAttribute('x2', x2);
    strikeLine.setAttribute('y2', y2);

    // Trigger line drawing animation
    strikeLine.classList.add('active');
  }

  function clearStrikeLine() {
    strikeLine.classList.remove('active');
    strikeLine.setAttribute('x1', 0);
    strikeLine.setAttribute('y1', 0);
    strikeLine.setAttribute('x2', 0);
    strikeLine.setAttribute('y2', 0);
  }

  /* ==========================================================================
     NEURAL AI ENGINE LOGIC (MINIMAX IMPLEMENTATION)
     ========================================================================== */
  function makeAIMove() {
    let targetIndex;
    
    if (aiDifficulty === 'easy') {
      targetIndex = selectRandomMove();
    } else {
      targetIndex = selectBestMove();
    }

    if (targetIndex !== undefined) {
      makeMove(targetIndex, 'O');
      if (gameActive) {
        switchTurn();
      }
    }
  }

  function selectRandomMove() {
    const emptyIndices = [];
    board.forEach((val, idx) => {
      if (val === '') emptyIndices.push(idx);
    });
    
    if (emptyIndices.length === 0) return;
    const randomIndex = Math.floor(Math.random() * emptyIndices.length);
    return emptyIndices[randomIndex];
  }

  // Minimax root invocation
  function selectBestMove() {
    let bestScore = -Infinity;
    let move;

    for (let i = 0; i < board.length; i++) {
      if (board[i] === '') {
        board[i] = 'O'; // Try move
        let score = minimax(board, 0, false);
        board[i] = ''; // Undo move

        if (score > bestScore) {
          bestScore = score;
          move = i;
        }
      }
    }
    return move;
  }

  // Recursive Minimax implementation
  function minimax(tempBoard, depth, isMaximizing) {
    // Evaluate base winning terminations
    const resultState = evaluateBoard(tempBoard);
    if (resultState === 'O') return 10 - depth; // Prefer quicker wins
    if (resultState === 'X') return depth - 10; // Prefer longer blocks
    if (resultState === 'draw') return 0;

    if (isMaximizing) {
      let bestScore = -Infinity;
      for (let i = 0; i < tempBoard.length; i++) {
        if (tempBoard[i] === '') {
          tempBoard[i] = 'O';
          let score = minimax(tempBoard, depth + 1, false);
          tempBoard[i] = '';
          bestScore = Math.max(bestScore, score);
        }
      }
      return bestScore;
    } else {
      let bestScore = Infinity;
      for (let i = 0; i < tempBoard.length; i++) {
        if (tempBoard[i] === '') {
          tempBoard[i] = 'X';
          let score = minimax(tempBoard, depth + 1, true);
          tempBoard[i] = '';
          bestScore = Math.min(bestScore, score);
        }
      }
      return bestScore;
    }
  }

  function evaluateBoard(tempBoard) {
    // Check wins
    for (let i = 0; i < winningConditions.length; i++) {
      const combo = winningConditions[i];
      if (tempBoard[combo[0]] !== '' && 
          tempBoard[combo[0]] === tempBoard[combo[1]] && 
          tempBoard[combo[1]] === tempBoard[combo[2]]) {
        return tempBoard[combo[0]];
      }
    }
    // Check tie
    if (!tempBoard.includes('')) return 'draw';
    return null;
  }

  /* ==========================================================================
     GAME RESET & CONTEXT TRIGGERS
     ========================================================================== */
  function resetBoard() {
    board = ['', '', '', '', '', '', '', '', ''];
    gameActive = true;
    currentPlayer = 'X';
    boardEl.setAttribute('data-turn', 'x');

    // Reset cell DOM representations
    cells.forEach(cell => {
      cell.className = 'grid-cell';
    });

    clearStrikeLine();
    resultModal.classList.add('hidden');

    p1Card.classList.add('active-turn');
    p2Card.classList.remove('active-turn');
  }

  function resetScoreboard() {
    scores = { p1: 0, p2: 0, ties: 0 };
    saveScores();
    updateScoreboardUI();
    resetBoard();
    playSound(440, 'sine', 0.15); // Clear confirmation tone
  }

  /* ==========================================================================
     EVENT BINDINGS & LISTENERS
     ========================================================================== */
  
  // Grid click
  cells.forEach(cell => {
    cell.addEventListener('click', handleCellClick);
  });

  // Action Buttons
  btnResetBoard.addEventListener('click', resetBoard);
  btnResetScores.addEventListener('click', resetScoreboard);
  btnPlayAgain.addEventListener('click', resetBoard);

  // Audio Toggle
  audioToggle.addEventListener('click', () => {
    soundEnabled = !soundEnabled;
    if (soundEnabled) {
      audioToggle.classList.remove('muted');
      audioToggle.innerHTML = `<i class="fa-solid fa-volume-high"></i>`;
      initAudio();
      playSound(523.25, 'sine', 0.1); // Quick activation beep
    } else {
      audioToggle.classList.add('muted');
      audioToggle.innerHTML = `<i class="fa-solid fa-volume-xmark"></i>`;
    }
  });

  // Mode Selection Tab buttons
  modeBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
      // Find element or parent button if icon clicked
      const targetBtn = e.target.closest('.mode-btn');
      modeBtns.forEach(b => b.classList.remove('active'));
      targetBtn.classList.add('active');

      gameMode = targetBtn.getAttribute('data-mode');

      // Adjust scoreboard label depending on mode
      if (gameMode === 'ai') {
        aiDifficultyContainer.classList.remove('hidden');
        p2Label.textContent = `AI (O)`;
      } else {
        aiDifficultyContainer.classList.add('hidden');
        p2Label.textContent = `Player O`;
      }
      
      resetBoard();
    });
  });

  // AI Difficulty buttons
  diffBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
      diffBtns.forEach(b => b.classList.remove('active'));
      e.target.classList.add('active');
      aiDifficulty = e.target.getAttribute('data-diff');
      resetBoard();
    });
  });

  // Initial load calls
  loadScores();
});
