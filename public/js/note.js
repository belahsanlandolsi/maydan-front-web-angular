
  // Script intégré pour garantir le fonctionnement immédiat
  document.addEventListener('DOMContentLoaded', function() {
    console.log('Bloc-note: Initialisation démarrée');

    // Attendre que le composant soit complètement chargé
    setTimeout(initializeEditor, 100);

    function initializeEditor() {
      // Référence éléments
      const editor = document.getElementById('editor');
      const titleInput = document.getElementById('noteTitle');
      const imgInput = document.getElementById('imgInput');
      const insertImageBtn = document.getElementById('insertImageBtn');
      const insertTableBtn = document.getElementById('insertTableBtn');
      const insertLinkBtn = document.getElementById('insertLinkBtn');
      const insertHrBtn = document.getElementById('insertHrBtn');
      const fontSizeSelect = document.getElementById('fontSizeSelect');
      const fontFamilySelect = document.getElementById('fontFamilySelect');
      const formatSelect = document.getElementById('formatSelect');
      const colorPicker = document.getElementById('colorPicker');
      const bgColorPicker = document.getElementById('bgColorPicker');
      const exportBtn = document.getElementById('exportBtn');
      const printBtn = document.getElementById('printBtn');
      const clearBtn = document.getElementById('clearBtn');
      const resetBtn = document.getElementById('resetBtn');
      const undoBtn = document.getElementById('undoBtn');
      const redoBtn = document.getElementById('redoBtn');
      const charCount = document.getElementById('charCount');
      const wordCount = document.getElementById('wordCount');
      const outdentBtn = document.getElementById('outdentBtn');
      const indentBtn = document.getElementById('indentBtn');

      // Vérification que tous les éléments nécessaires existent
      if (!editor) {
        console.error('Élément éditeur introuvable');
        return;
      }

      console.log('Bloc-note: Tous les éléments trouvés');

      // Historique pour undo/redo
      let history = [];
      let historyIndex = -1;

      // Sauvegarder l'état actuel
      function saveState() {
        const content = editor.innerHTML;
        if (history[historyIndex] === content) return;

        if (historyIndex < history.length - 1) {
          history = history.slice(0, historyIndex + 1);
        }

        history.push(content);
        historyIndex++;

        if (history.length > 50) {
          history.shift();
          historyIndex--;
        }

        updateUndoRedoButtons();
      }

      // Mettre à jour l'état des boutons undo/redo
      function updateUndoRedoButtons() {
        if (undoBtn) undoBtn.disabled = historyIndex <= 0;
        if (redoBtn) redoBtn.disabled = historyIndex >= history.length - 1;
      }

      // Initialiser l'historique
      saveState();

      // Écouter les changements dans l'éditeur
      editor.addEventListener('input', saveState);

      // Fonctions undo/redo
      if (undoBtn) {
        undoBtn.addEventListener('click', () => {
          if (historyIndex > 0) {
            historyIndex--;
            editor.innerHTML = history[historyIndex];
            updateUndoRedoButtons();
          }
        });
      }

      if (redoBtn) {
        redoBtn.addEventListener('click', () => {
          if (historyIndex < history.length - 1) {
            historyIndex++;
            editor.innerHTML = history[historyIndex];
            updateUndoRedoButtons();
          }
        });
      }

      // Fonction pour appliquer le formatage
      function applyFormatting(cmd, value = null) {
        const selection = window.getSelection();
        if (!selection.rangeCount) return;

        const range = selection.getRangeAt(0);

        // Essayer execCommand d'abord
        if (typeof document.execCommand === 'function') {
          try {
            const success = document.execCommand(cmd, false, value);
            if (success) {
              editor.focus();
              return;
            }
          } catch (e) {
            console.warn('execCommand failed:', e);
          }
        }

        // Fallback manuel pour certaines commandes
        switch(cmd) {
          case 'bold':
            wrapSelectionWithTag('strong');
            break;
          case 'italic':
            wrapSelectionWithTag('em');
            break;
          case 'underline':
            wrapSelectionWithStyle('text-decoration', 'underline');
            break;
          case 'strikeThrough':
            wrapSelectionWithTag('s');
            break;
          case 'insertUnorderedList':
            wrapSelectionWithTag('ul', true);
            break;
          case 'insertOrderedList':
            wrapSelectionWithTag('ol', true);
            break;
          case 'justifyLeft':
            wrapSelectionWithStyle('text-align', 'left');
            break;
          case 'justifyCenter':
            wrapSelectionWithStyle('text-align', 'center');
            break;
          case 'justifyRight':
            wrapSelectionWithStyle('text-align', 'right');
            break;
          case 'justifyFull':
            wrapSelectionWithStyle('text-align', 'justify');
            break;
          default:
            console.warn('Commande non supportée:', cmd);
        }

        editor.focus();
      }

      // Fonction pour envelopper la sélection avec une balise
      function wrapSelectionWithTag(tagName, isBlock = false) {
        const selection = window.getSelection();
        if (!selection.rangeCount) return;

        const range = selection.getRangeAt(0);

        if (range.collapsed) {
          // Pas de sélection, on insère juste la balise
          const element = document.createElement(tagName);
          element.textContent = ' ';
          range.insertNode(element);

          // Placer le curseur dans l'élément
          const newRange = document.createRange();
          newRange.setStart(element, 0);
          newRange.setEnd(element, 0);
          selection.removeAllRanges();
          selection.addRange(newRange);
        } else {
          // Il y a une sélection, on l'enveloppe
          const content = range.extractContents();
          const wrapper = document.createElement(tagName);
          wrapper.appendChild(content);
          range.insertNode(wrapper);
        }
      }

      // Fonction pour appliquer un style à la sélection
      function wrapSelectionWithStyle(property, value) {
        const selection = window.getSelection();
        if (!selection.rangeCount) return;

        const range = selection.getRangeAt(0);

        if (range.collapsed) {
          // Pas de sélection, on insère un span avec le style
          const span = document.createElement('span');
          span.style[property] = value;
          span.textContent = ' ';
          range.insertNode(span);

          // Placer le curseur dans le span
          const newRange = document.createRange();
          newRange.setStart(span, 0);
          newRange.setEnd(span, 0);
          selection.removeAllRanges();
          selection.addRange(newRange);
        } else {
          // Il y a une sélection, on l'enveloppe avec un span
          const content = range.extractContents();
          const wrapper = document.createElement('span');
          wrapper.style[property] = value;
          wrapper.appendChild(content);
          range.insertNode(wrapper);
        }
      }

      // Commandes de formatage
      document.querySelectorAll('.toolbar button.format-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const cmd = btn.dataset.cmd;
          applyFormatting(cmd);
        });
      });

      // Fonction utilitaire : insérer du HTML à la position du caret
      function insertHTMLAtCaret(html) {
        const sel = window.getSelection();
        if (!sel || sel.rangeCount === 0) {
          editor.insertAdjacentHTML('beforeend', html);
          placeCaretAtEnd(editor);
          return editor.querySelectorAll('table')[editor.querySelectorAll('table').length - 1] || null;
        }

        const range = sel.getRangeAt(0);
        range.deleteContents();

        const temp = document.createElement('div');
        temp.innerHTML = html;
        const frag = document.createDocumentFragment();

        let node = temp.firstChild;
        const nodes = [];
        while (node) {
          nodes.push(node);
          node = node.nextSibling;
        }

        nodes.forEach(node => frag.appendChild(node));

        range.insertNode(frag);

        // Placer le curseur après l'insertion
        if (nodes.length > 0) {
          const newRange = document.createRange();
          newRange.setStartAfter(nodes[nodes.length - 1]);
          newRange.collapse(true);
          sel.removeAllRanges();
          sel.addRange(newRange);
        }

        editor.focus();
        return nodes[nodes.length - 1] || null;
      }

      function placeCaretInElement(el) {
        if(!el) return;
        el.focus();
        const range = document.createRange();
        range.selectNodeContents(el);
        range.collapse(true);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
      }

      function placeCaretAtEnd(el) {
        el.focus();
        if (typeof window.getSelection != "undefined" && typeof document.createRange != "undefined") {
          const range = document.createRange();
          range.selectNodeContents(el);
          range.collapse(false);
          const sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(range);
        }
      }

      // Insertion image
      if (insertImageBtn) {
        insertImageBtn.addEventListener('click', () => imgInput.click());
      }

      if (imgInput) {
        imgInput.addEventListener('change', (e) => {
          const files = e.target.files;
          if(!files || files.length === 0) return;

          Array.from(files).forEach(f => {
            const reader = new FileReader();
            reader.onload = function(ev) {
              const src = ev.target.result;
              const html = `<img src="${src}" alt="Image insérée" style="max-width: 100%; height: auto; display: block; margin: 16px 0; border-radius: 8px; box-shadow: 0 4px 12px rgba(0,0,0,0.1); border: 1px solid rgba(0,0,0,.08);">`;
              insertHTMLAtCaret(html);
              showNotification('Image insérée avec succès');
            };
            reader.readAsDataURL(f);
          });

          imgInput.value = '';
        });
      }

      // Insertion tableau DIRECTEMENT dans l'éditeur
      if (insertTableBtn) {
        insertTableBtn.addEventListener('click', () => {
          // Demander le nombre de lignes et colonnes avec des prompts
          const rows = parseInt(prompt('Nombre de lignes (incluant l\'en-tête)?', '3')) || 3;
          const cols = parseInt(prompt('Nombre de colonnes?', '3')) || 3;

          if (rows < 1 || cols < 1) {
            alert('Veuillez entrer des valeurs valides');
            return;
          }

          // Construction du tableau avec meilleur style
          let html = '<table style="border-collapse: collapse; margin: 20px 0; width: 100%; box-shadow: 0 4px 12px rgba(0,0,0,0.1); border-radius: 8px; overflow: hidden; background: #fff; border: 1px solid #e2e8f0;">';

          // En-tête
          html += '<thead><tr style="background-color: #f1f5f9;">';
          for(let c = 0; c < cols; c++) {
            html += `<th style="border: 1px solid #e2e8f0; padding: 14px; text-align: left; font-weight: 600; color: #0f172a; border-bottom: 2px solid #cbd5e1;">En-tête ${c+1}</th>`;
          }
          html += '</tr></thead><tbody>';

          // Corps du tableau
          for(let r = 1; r < rows; r++) {
            html += '<tr>';
            for(let c = 0; c < cols; c++) {
              html += `<td style="border: 1px solid #e2e8f0; padding: 14px; text-align: left;">Cellule ${r+1}.${c+1}</td>`;
            }
            html += '</tr>';
          }
          html += '</tbody></table>';

          const table = insertHTMLAtCaret(html);

          if(table) {
            const firstTh = table.querySelector('th');
            if(firstTh) {
              firstTh.innerHTML = '';
              placeCaretInElement(firstTh);
            } else {
              placeCaretAtEnd(editor);
            }
          }

          showNotification('Tableau créé avec succès');
        });
      }

      // Insertion de lien DIRECTEMENT dans l'éditeur
      if (insertLinkBtn) {
        insertLinkBtn.addEventListener('click', () => {
          // Demander l'URL et le texte avec des prompts
          const url = prompt('URL du lien?', 'https://exemple.com') || 'https://exemple.com';
          const text = prompt('Texte du lien (optionnel)?', '') || url;

          if (!url) {
            alert('Veuillez entrer une URL valide');
            return;
          }

          const html = `<a href="${url}" target="_blank" style="color: #3b82f6; text-decoration: underline;">${text}</a>`;
          insertHTMLAtCaret(html);
          showNotification('Lien inséré avec succès');
        });
      }

      // Insertion de ligne horizontale
      if (insertHrBtn) {
        insertHrBtn.addEventListener('click', () => {
          insertHTMLAtCaret('<hr style="border: none; border-top: 1px solid rgba(0,0,0,.12); margin: 32px 0;">');
          showNotification('Ligne horizontale insérée');
        });
      }

      // Changer le format (paragraphe, titre, etc.)
      if (formatSelect) {
        formatSelect.addEventListener('change', () => {
          const format = formatSelect.value;
          if (!format) return;

          // Utiliser une méthode alternative à execCommand
          const selection = window.getSelection();
          if (selection.rangeCount) {
            const range = selection.getRangeAt(0);

            // Si pas de sélection, on crée un nouvel élément
            if (range.collapsed) {
              const element = document.createElement(format);
              element.innerHTML = '<br>';
              range.insertNode(element);

              // Placer le curseur dans le nouvel élément
              const newRange = document.createRange();
              newRange.setStart(element, 0);
              newRange.setEnd(element, 0);
              selection.removeAllRanges();
              selection.addRange(newRange);
            } else {
              // Si il y a une sélection, on l'enveloppe
              const content = range.extractContents();
              const wrapper = document.createElement(format);
              wrapper.appendChild(content);
              range.insertNode(wrapper);
            }
          }

          editor.focus();
          formatSelect.value = 'p'; // Réinitialiser la sélection
        });
      }

      // Changer la police
      if (fontFamilySelect) {
        fontFamilySelect.addEventListener('change', () => {
          const font = fontFamilySelect.value;
          if (!font) {
            // Retirer le formatage
            wrapSelectionWithStyle('font-family', '');
          } else {
            wrapSelectionWithStyle('font-family', font);
          }
          editor.focus();
        });
      }

      // Changer la taille de police
      if (fontSizeSelect) {
        fontSizeSelect.addEventListener('change', () => {
          const size = fontSizeSelect.value;
          if(!size) {
            // Retirer le formatage de taille
            wrapSelectionWithStyle('font-size', '');
            return;
          }

          // Fallback pour la taille de police
          const sizes = {
            '1': 'xx-small',
            '2': 'small',
            '3': 'medium',
            '4': 'large',
            '5': 'x-large',
            '6': 'xx-large',
            '7': 'xxx-large'
          };
          wrapSelectionWithStyle('font-size', sizes[size] || 'medium');

          fontSizeSelect.value = '';
        });
      }

      // Changer la couleur du texte
      if (colorPicker) {
        colorPicker.addEventListener('change', () => {
          const color = colorPicker.value;
          wrapSelectionWithStyle('color', color);
        });
      }

      // Changer la couleur de fond
      if (bgColorPicker) {
        bgColorPicker.addEventListener('click', (e) => {
          // Empêcher la fermeture du sélecteur de couleur
          e.stopPropagation();
        });

        bgColorPicker.addEventListener('change', () => {
          const color = bgColorPicker.value;
          wrapSelectionWithStyle('background-color', color);
        });
      }

      // Indentation
      if (indentBtn) {
        indentBtn.addEventListener('click', () => {
          wrapSelectionWithStyle('margin-left', '40px');
          editor.focus();
        });
      }

      if (outdentBtn) {
        outdentBtn.addEventListener('click', () => {
          wrapSelectionWithStyle('margin-left', '0');
          editor.focus();
        });
      }

      // Compter les caractères et mots
      function updateCounters() {
        const text = editor.innerText || '';
        const chars = text.length;
        const words = text.trim() ? text.trim().split(/\s+/).length : 0;

        if (charCount) charCount.textContent = `${chars} caractères`;
        if (wordCount) wordCount.textContent = `${words} mots`;
      }

      editor.addEventListener('input', updateCounters);
      updateCounters();

      // Effacer le contenu de bienvenue au premier clic
      let firstClick = true;
      editor.addEventListener('click', () => {
        if (firstClick) {
          const content = editor.innerHTML.trim();
          if (content.includes('Bienvenue dans votre bloc-note avancé')) {
            editor.innerHTML = '<p><br></p>';
            placeCaretAtEnd(editor);
            saveState();
          }
          firstClick = false;
        }
      });

      // Export: télécharge HTML de la note
      if (exportBtn) {
        exportBtn.addEventListener('click', () => {
          const title = (titleInput && titleInput.value) ? titleInput.value.replace(/[^\w\-]+/g,'_') : 'note';
          const html = `<!doctype html>
    <html lang="fr">
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1">
      <title>${title}</title>
      <style>
        body {
          font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Arial, sans-serif;
          line-height: 1.6;
          max-width: 800px;
          margin: 0 auto;
          padding: 20px;
          color: #333;
        }
        img { max-width: 100%; height: auto; }
        table { border-collapse: collapse; width: 100%; margin: 20px 0; }
        table td, table th { border: 1px solid #e2e8f0; padding: 14px; text-align: left; }
        table th { background-color: #f1f5f9; font-weight: 600; }
        blockquote { border-left: 4px solid #3b82f6; margin: 24px 0; padding: 16px 20px; background: #eff6ff; border-radius: 0 8px 8px 0; }
        pre { background: #1e293b; color: #f1f5f9; padding: 20px; border-radius: 8px; overflow-x: auto; }
        code { background: #f1f5f9; padding: 2px 6px; border-radius: 4px; }
        pre code { background: transparent; padding: 0; }
        a { color: #3b82f6; text-decoration: underline; }
      </style>
    </head>
    <body>
      ${titleInput && titleInput.value ? `<h1>${titleInput.value}</h1>` : ''}
      ${editor.innerHTML}
    </body>
    </html>`;
          const blob = new Blob([html], {type:'text/html'});
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = title + '.html';
          a.click();
          URL.revokeObjectURL(url);

          // Notification
          showNotification('Document exporté avec succès!');
        });
      }

      // Impression
      if (printBtn) {
        printBtn.addEventListener('click', () => {
          const printWindow = window.open('', '_blank');
          printWindow.document.write(`
            <!DOCTYPE html>
            <html>
            <head>
              <title>${titleInput && titleInput.value ? titleInput.value : 'Note'}</title>
              <style>
                body { font-family: Arial, sans-serif; line-height: 1.6; max-width: 800px; margin: 0 auto; padding: 20px; }
                img { max-width: 100%; height: auto; }
                table { border-collapse: collapse; width: 100%; }
                table td, table th { border: 1px solid #ddd; padding: 8px; }
                table th { background-color: #f5f5f5; }
                blockquote { border-left: 4px solid #ddd; margin: 16px 0; padding-left: 16px; }
                @media print {
                  body { padding: 0; }
                }
              </style>
            </head>
            <body>
              ${titleInput && titleInput.value ? `<h1>${titleInput.value}</h1>` : ''}
              ${editor.innerHTML}
            </body>
            </html>
          `);
          printWindow.document.close();
          printWindow.focus();
          printWindow.print();
          printWindow.close();
        });
      }

      // Reset editor (remet à l'état initial)
      if (resetBtn) {
        resetBtn.addEventListener('click', () => {
          if(!confirm('Êtes-vous sûr de vouloir réinitialiser le bloc-note ?')) return;
          editor.innerHTML = '<h2>Bienvenue dans votre bloc-note avancé</h2><p>Commencez à écrire votre note ici...</p>';
          if (titleInput) titleInput.value = '';
          editor.focus();
          saveState();
          firstClick = true;
          showNotification('Bloc-note réinitialisé');
        });
      }

      // Clear editor (vide complètement)
      if (clearBtn) {
        clearBtn.addEventListener('click', () => {
          if(!confirm('Êtes-vous sûr de vouloir effacer tout le contenu ?')) return;
          editor.innerHTML = '<p><br></p>';
          if (titleInput) titleInput.value = '';
          editor.focus();
          saveState();
          showNotification('Contenu effacé');
        });
      }

      // Raccourcis clavier
      window.addEventListener('keydown', (e) => {
        // Ctrl+S pour exporter HTML
        if((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
          e.preventDefault();
          if (exportBtn) exportBtn.click();
        }

        // Ctrl+Z pour undo
        if((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
          e.preventDefault();
          if (undoBtn) undoBtn.click();
        }

        // Ctrl+Y ou Ctrl+Shift+Z pour redo
        if(((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') ||
           ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && e.shiftKey)) {
          e.preventDefault();
          if (redoBtn) redoBtn.click();
        }
      });

      // Mettre à jour les boutons de formatage selon la sélection
      function updateToolbarState() {
        // Mettre à jour les boutons de formatage (gras, italique, etc.)
        document.querySelectorAll('.format-btn').forEach(btn => {
          const cmd = btn.dataset.cmd;
          try {
            if (typeof document.execCommand === 'function') {
              const isActive = document.queryCommandState(cmd);
              btn.classList.toggle('active', isActive);
            }
          } catch(e) {
            // Ignorer les erreurs pour certaines commandes
          }
        });
      }

      editor.addEventListener('click', updateToolbarState);
      editor.addEventListener('keyup', updateToolbarState);

      // Fonction pour afficher les notifications
      function showNotification(message) {
        const notification = document.createElement('div');
        notification.className = 'notification';
        notification.textContent = message;
        document.body.appendChild(notification);

        setTimeout(() => {
          notification.remove();
        }, 3000);
      }

      // Placer le curseur à la fin au chargement
      placeCaretAtEnd(editor);

      console.log('Bloc-note: Initialisation terminée avec succès');
    }
  });

