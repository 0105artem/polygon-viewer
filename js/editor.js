/**
 * Модуль для редактирования полигонов
 */
class EditorManager {
    constructor(mapManager) {
        this.mapManager = mapManager;
        
        // Режимы работы
        this.MODES = {
            VIEW: 'view',
            EDIT: 'edit',
            EDIT_POINTS: 'edit_points',
            DRAW: 'draw'
        };
        
        // Текущее состояние
        this.mode = this.MODES.VIEW;
        this.selectedPolygons = []; // Массив выбранных полигонов
        this.selectedPoints = []; // Массив индексов выбранных точек
        this.selectedPointMarker = null; // Выбранный маркер точки для удаления
        this.editingPolygon = null; // Полигон в режиме редактирования точек
        this.pointMarkers = []; // Маркеры точек
        this.drawingPoints = []; // Точки нового полигона при рисовании
        this.drawingPolygon = null; // Временный полигон при рисовании
        
        // Рамка выделения
        this.boxSelectMode = false;
        this.selectionBox = null;
        this.blockingOverlay = null;
        this.selectionStartPixel = null;
        this.isDrawingSelection = false;
        
        // Перемещение полигонов
        this.isDraggingPolygon = false;
        this.polygonDragStart = null;
        this.polygonsDragStartCoords = null; // Map для хранения начальных координат всех выбранных полигонов
        
        // История изменений
        this.history = [];
        this.historyIndex = -1;
        this.maxHistorySize = 50;
        
        // Флаг несохраненных изменений
        this.hasUnsavedChanges = false;
        
        // UI элементы
        this.toolbar = null;
        this.modeIndicator = null;
        
        this.initUI();
        this.initKeyboardShortcuts();
    }
    
    /**
     * Инициализирует UI элементы
     */
    initUI() {
        // Находим элементы
        this.toolbar = document.getElementById('editor-toolbar');
        
        // Кнопки
        this.editBtn = document.getElementById('edit-mode-btn');
        this.newPolygonBtn = document.getElementById('new-polygon-btn');
        this.deleteBtn = document.getElementById('delete-btn');
        this.boxSelectBtn = document.getElementById('box-select-btn');
        this.saveBtn = document.getElementById('save-changes-btn');
        this.cancelBtn = document.getElementById('cancel-edit-btn');
        
        // Обработчики
        this.editBtn.addEventListener('click', () => this.toggleEditMode());
        this.newPolygonBtn.addEventListener('click', () => this.startDrawing());
        this.deleteBtn.addEventListener('click', () => this.deleteSelected());
        this.boxSelectBtn.addEventListener('click', () => this.toggleBoxSelectMode());
        this.saveBtn.addEventListener('click', () => this.saveChanges());
        this.cancelBtn.addEventListener('click', () => this.cancelEdit());
        
        this.updateUI();
    }
    
    /**
     * Инициализирует горячие клавиши
     */
    initKeyboardShortcuts() {
        document.addEventListener('keydown', (e) => {
            // Ctrl+Z - отменить
            if (e.ctrlKey && e.key === 'z') {
                e.preventDefault();
                this.undo();
            }
            
            // Ctrl+Y - повторить
            if (e.ctrlKey && e.key === 'y') {
                e.preventDefault();
                this.redo();
            }
            
            // Ctrl+S - сохранить
            if (e.ctrlKey && e.key === 's') {
                e.preventDefault();
                this.saveChanges();
            }
            
            // Delete - удалить выбранное
            if (e.key === 'Delete' && !this.isInputFocused()) {
                e.preventDefault();
                
                // Shift+Delete в EDIT_POINTS - удалить весь полигон
                if (e.shiftKey && this.mode === this.MODES.EDIT_POINTS) {
                    this.deleteCurrentPolygon();
                } else {
                    this.deleteSelected();
                }
            }
            
            // E - переключить режим редактирования
            if (e.key === 'e' && !this.isInputFocused()) {
                e.preventDefault();
                this.toggleEditMode();
            }
            
            // N - новый полигон
            if (e.key === 'n' && !this.isInputFocused() && this.mode === this.MODES.EDIT) {
                e.preventDefault();
                this.startDrawing();
            }
            
            // B - режим рамки выделения
            if (e.key === 'b' && !this.isInputFocused() && this.mode === this.MODES.EDIT_POINTS) {
                e.preventDefault();
                this.toggleBoxSelectMode();
            }
            
            // Delete - удалить выбранное
            if ((e.key === 'Delete' || e.key === 'Backspace') && !this.isInputFocused()) {
                if (this.mode === this.MODES.EDIT || this.mode === this.MODES.EDIT_POINTS) {
                    e.preventDefault();
                    this.deleteSelected();
                }
            }
            
            // Escape - отменить текущее действие
            if (e.key === 'Escape') {
                e.preventDefault();
                this.cancelCurrentAction();
            }
        });
    }
    
    /**
     * Проверяет, находится ли фокус на поле ввода
     */
    isInputFocused() {
        const activeElement = document.activeElement;
        return activeElement.tagName === 'INPUT' || 
               activeElement.tagName === 'TEXTAREA' ||
               activeElement.isContentEditable;
    }
    
    /**
     * Переключает режим редактирования
     */
    toggleEditMode() {
        if (this.mode === this.MODES.VIEW) {
            this.enterEditMode();
        } else {
            this.exitEditMode();
        }
    }
    
    /**
     * Входит в режим редактирования
     */
    enterEditMode() {
        this.mode = this.MODES.EDIT;
        
        // Отключаем попапы
        this.mapManager.disableBalloons();
        
        // Устанавливаем обработчик клика на полигоны
        this.setupPolygonClickHandler();
        
        // Устанавливаем обработчик клика на пустую область карты
        this.setupMapClickHandler();
        
        // Настраиваем перемещение полигонов
        this.setupPolygonDragging();
        
        // Если есть подсвеченный полигон, сразу переходим в режим редактирования точек
        if (this.mapManager.highlightedPolygon) {
            console.log('Переход VIEW → EDIT → EDIT_POINTS (подсвеченный полигон)');
            this.selectPolygonForEditing(this.mapManager.highlightedPolygon);
        } else {
            this.updateUI();
        }
        
        console.log('Режим редактирования включен');
    }
    
    /**
     * Выходит из режима редактирования
     */
    exitEditMode() {
        // Проверяем несохраненные изменения
        if (this.hasUnsavedChanges) {
            if (!confirm('Есть несохраненные изменения. Выйти без сохранения?')) {
                return;
            }
        }
        
        this.mode = this.MODES.VIEW;
        this.clearSelection();
        
        // Отключаем draggable для всех полигонов
        this.mapManager.polygonCollection.each(p => {
            p.options.set('draggable', false);
        });
        
        this.updateUI();
        
        // Включаем попапы
        this.mapManager.enableBalloons();
        
        console.log('Режим редактирования выключен');
    }
    
    /**
     * Начинает рисование нового полигона
     */
    startDrawing() {
        console.log('Начало рисования нового полигона');
        this.mode = this.MODES.DRAW;
        this.drawingPoints = [];
        this.updateUI();
        // TODO: Реализация в следующих итерациях
    }
    
    /**
     * Выбирает точку для редактирования/удаления
     */
    selectPoint(marker, index, multiSelect = false) {
        // Множественный выбор (Ctrl+клик)
        if (multiSelect) {
            const markerIndex = this.selectedPoints.indexOf(index);
            
            if (markerIndex !== -1) {
                // Точка уже выбрана - снимаем выделение
                console.log(`Точка ${index} снята с выделения`);
                this.selectedPoints.splice(markerIndex, 1);
                
                // Возвращаем обычный цвет
                marker.options.set('iconImageHref', 'data:image/svg+xml;base64,' + btoa(`
                    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20">
                        <circle cx="10" cy="10" r="7" fill="#f5f5f5" fill-opacity="0.8" stroke="#999999" stroke-width="1.5"/>
                    </svg>
                `));
            } else {
                // Добавляем точку к выбранным
                console.log(`Точка ${index} добавлена к выбранным`);
                this.selectedPoints.push(index);
                
                // Выделяем синим цветом (множественный выбор)
                marker.options.set('iconImageHref', 'data:image/svg+xml;base64,' + btoa(`
                    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20">
                        <circle cx="10" cy="10" r="7" fill="#4488ff" fill-opacity="0.9" stroke="#0044cc" stroke-width="2"/>
                    </svg>
                `));
            }
            
            console.log(`Выбрано точек: ${this.selectedPoints.length}`);
        } else {
            // Одиночный выбор - снимаем выделение со всех предыдущих
            console.log(`Точка ${index} выбрана (одиночный выбор)`);
            
            // Снимаем выделение со всех точек
            this.pointMarkers.forEach(m => {
                if (m) {
                    m.options.set('iconImageHref', 'data:image/svg+xml;base64,' + btoa(`
                        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20">
                            <circle cx="10" cy="10" r="7" fill="#f5f5f5" fill-opacity="0.8" stroke="#999999" stroke-width="1.5"/>
                        </svg>
                    `));
                }
            });
            
            // Выделяем новую точку (синий цвет - как при множественном выборе)
            marker.options.set('iconImageHref', 'data:image/svg+xml;base64,' + btoa(`
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20">
                    <circle cx="10" cy="10" r="7" fill="#4488ff" fill-opacity="0.9" stroke="#0044cc" stroke-width="2"/>
                </svg>
            `));
            
            this.selectedPointMarker = marker;
            this.selectedPoints = [index];
        }
    }
    
    /**
     * Удаляет выбранные элементы
     */
    deleteSelected() {
        if (this.mode === this.MODES.EDIT_POINTS) {
            if (this.selectedPoints.length > 0) {
                // Удаляем выбранные точки
                if (this.selectedPoints.length === 1) {
                    this.deletePoint();
                } else {
                    this.deleteMultiplePoints();
                }
            } else {
                // Нет выбранных точек - предлагаем удалить весь полигон
                this.deleteCurrentPolygon();
            }
        } else if (this.mode === this.MODES.EDIT && this.selectedPolygons.length > 0) {
            this.deletePolygons();
        }
    }
    
    /**
     * Удаляет текущий редактируемый полигон (в режиме EDIT_POINTS)
     */
    deleteCurrentPolygon() {
        if (!this.editingPolygon) return;
        
        const confirm = window.confirm('Удалить весь полигон?');
        if (!confirm) return;
        
        console.log('Удаление текущего полигона');
        
        // Сохраняем ссылку на полигон
        const polygonToDelete = this.editingPolygon;
        
        // Сохраняем в историю
        this.saveToHistory({
            type: 'deletePolygon',
            polygon: {
                id: polygonToDelete.properties.get('feature').id,
                geometry: polygonToDelete.geometry.getCoordinates()
            }
        });
        
        // Очищаем точки и состояние ПЕРЕД удалением полигона
        this.clearPointMarkers();
        this.editingPolygon = null;
        this.selectedPolygons = [];
        this.selectedPointMarker = null;
        this.selectedPoints = [];
        
        // Удаляем полигон из коллекции (не из map.geoObjects!)
        this.mapManager.polygonCollection.remove(polygonToDelete);
        
        // Переходим в EDIT
        this.mode = this.MODES.EDIT;
        
        this.hasUnsavedChanges = true;
        this.updateUI();
        
        console.log('Полигон удален, переход в EDIT');
    }
    
    /**
     * Удаляет выбранные полигоны
     */
    deletePolygons() {
        if (this.selectedPolygons.length === 0) return;
        
        const count = this.selectedPolygons.length;
        const confirm = window.confirm(`Удалить ${count} полигон(ов)?`);
        
        if (!confirm) return;
        
        console.log(`Удаление ${count} полигонов`);
        
        // Сохраняем в историю перед удалением
        this.saveToHistory({
            type: 'deletePolygons',
            polygons: this.selectedPolygons.map(p => ({
                id: p.properties.get('feature').id,
                geometry: p.geometry.getCoordinates()
            }))
        });
        
        // Удаляем полигоны из коллекции
        this.selectedPolygons.forEach(polygon => {
            this.mapManager.polygonCollection.remove(polygon);
        });
        
        // Очищаем выбор
        this.selectedPolygons = [];
        
        this.hasUnsavedChanges = true;
        this.updateUI();
    }
    
    /**
     * Добавляет точку в полигон в указанной позиции
     */
    addPointAtPosition(coords) {
        if (!this.editingPolygon) return;
        
        const coordinates = this.editingPolygon.geometry.getCoordinates()[0];
        
        // Находим ближайшее ребро полигона
        let minDistance = Infinity;
        let insertIndex = -1;
        
        for (let i = 0; i < coordinates.length - 1; i++) {
            const p1 = coordinates[i];
            const p2 = coordinates[i + 1];
            
            // Вычисляем расстояние от точки до ребра
            const distance = this.pointToSegmentDistance(coords, p1, p2);
            
            if (distance < minDistance) {
                minDistance = distance;
                insertIndex = i + 1;
            }
        }
        
        if (insertIndex === -1) return;
        
        console.log(`Добавление точки после индекса ${insertIndex - 1}`);
        
        // Вставляем новую точку
        coordinates.splice(insertIndex, 0, coords);
        
        // Обновляем геометрию полигона
        this.editingPolygon.geometry.setCoordinates([coordinates]);
        
        // Сохраняем в историю
        this.saveToHistory({
            type: 'addPoint',
            polygonId: this.editingPolygon.properties.get('feature').id,
            pointIndex: insertIndex,
            coords: coords
        });
        
        // Пересоздаем маркеры
        this.showPolygonPoints(this.editingPolygon);
        
        this.hasUnsavedChanges = true;
        this.updateUI();
    }
    
    /**
     * Вычисляет расстояние от точки до отрезка
     */
    pointToSegmentDistance(point, segmentStart, segmentEnd) {
        const [px, py] = point;
        const [x1, y1] = segmentStart;
        const [x2, y2] = segmentEnd;
        
        const A = px - x1;
        const B = py - y1;
        const C = x2 - x1;
        const D = y2 - y1;
        
        const dot = A * C + B * D;
        const lenSq = C * C + D * D;
        let param = -1;
        
        if (lenSq !== 0) {
            param = dot / lenSq;
        }
        
        let xx, yy;
        
        if (param < 0) {
            xx = x1;
            yy = y1;
        } else if (param > 1) {
            xx = x2;
            yy = y2;
        } else {
            xx = x1 + param * C;
            yy = y1 + param * D;
        }
        
        const dx = px - xx;
        const dy = py - yy;
        
        return Math.sqrt(dx * dx + dy * dy);
    }
    
    /**
     * Удаляет несколько выбранных точек
     */
    deleteMultiplePoints() {
        if (!this.editingPolygon || this.selectedPoints.length === 0) return;
        
        const coordinates = this.editingPolygon.geometry.getCoordinates()[0];
        
        // Сортируем индексы по убыванию для корректного удаления
        const sortedIndices = [...this.selectedPoints].sort((a, b) => b - a);
        
        console.log(`Удаление ${sortedIndices.length} точек:`, sortedIndices);
        
        // Проверка: сколько точек останется после удаления
        const remainingPoints = coordinates.length - sortedIndices.length;
        if (remainingPoints < 4) { // 3 уникальные + 1 замыкающая
            console.warn('Нельзя удалить точки: должно остаться минимум 3 точки');
            alert(`Нельзя удалить ${sortedIndices.length} точек: полигон должен иметь минимум 3 точки`);
            return;
        }
        
        // Удаляем точки (с конца, чтобы индексы не сбивались)
        sortedIndices.forEach(idx => {
            coordinates.splice(idx, 1);
        });
        
        // Обновляем замыкающую точку (последняя всегда = первая)
        coordinates[coordinates.length - 1] = coordinates[0];
        
        // Обновляем геометрию полигона
        this.editingPolygon.geometry.setCoordinates([coordinates]);
        
        // Сохраняем в историю
        this.saveToHistory({
            type: 'deleteMultiplePoints',
            polygonId: this.editingPolygon.properties.get('feature').id,
            pointIndices: sortedIndices
        });
        
        // Сбрасываем выбор
        this.selectedPointMarker = null;
        this.selectedPoints = [];
        
        // Пересоздаем маркеры
        this.showPolygonPoints(this.editingPolygon);
        
        this.hasUnsavedChanges = true;
        this.updateUI();
    }
    
    /**
     * Удаляет выбранную точку полигона
     */
    deletePoint() {
        if (!this.editingPolygon || this.selectedPoints.length === 0) return;
        
        const pointIndex = this.selectedPoints[0];
        const coordinates = this.editingPolygon.geometry.getCoordinates()[0];
        
        // Проверка минимума 3 уникальных точки (4 с учетом замыкающей)
        if (coordinates.length <= 4) {
            console.warn('Нельзя удалить точку: минимум 3 точки для полигона');
            alert('Нельзя удалить точку: полигон должен иметь минимум 3 точки');
            return;
        }
        
        console.log(`Удаление точки ${pointIndex} из ${coordinates.length - 1} уникальных точек`);
        
        // Удаляем точку из массива координат
        coordinates.splice(pointIndex, 1);
        
        // Обновляем замыкающую точку (последняя всегда = первая)
        coordinates[coordinates.length - 1] = coordinates[0];
        
        // Обновляем геометрию полигона
        this.editingPolygon.geometry.setCoordinates([coordinates]);
        
        // Сохраняем в историю
        this.saveToHistory({
            type: 'deletePoint',
            polygonId: this.editingPolygon.properties.get('feature').id,
            pointIndex: pointIndex
        });
        
        // Сбрасываем выбор
        this.selectedPointMarker = null;
        this.selectedPoints = [];
        
        // Пересоздаем маркеры
        this.showPolygonPoints(this.editingPolygon);
        
        this.hasUnsavedChanges = true;
        this.updateUI();
    }
    
    /**
     * Сохраняет изменения
     */
    saveChanges() {
        console.log('Сохранение изменений...');
        // TODO: Реализация в следующих итерациях
        this.hasUnsavedChanges = false;
        this.updateUI();
    }
    
    /**
     * Отменяет редактирование
     */
    cancelEdit() {
        if (this.hasUnsavedChanges) {
            if (!confirm('Отменить все изменения?')) {
                return;
            }
        }
        
        this.exitEditMode();
    }
    
    /**
     * Отменяет текущее действие
     */
    cancelCurrentAction() {
        // Если рисуем рамку выделения - отменяем её
        if (this.isDrawingSelection) {
            this.cancelSelectionBox();
            return;
        }
        
        if (this.mode === this.MODES.DRAW) {
            // Отменить рисование
            this.mode = this.MODES.EDIT;
            this.drawingPoints = [];
            if (this.drawingPolygon) {
                // TODO: Удалить временный полигон
            }
            this.updateUI();
        } else if (this.mode === this.MODES.EDIT_POINTS) {
            // Выйти из режима редактирования точек
            this.exitPointEditMode();
        } else if (this.mode === this.MODES.EDIT) {
            // Снять выделение
            this.clearSelection();
        }
    }
    
    /**
     * Отменяет рисование рамки выделения
     */
    cancelSelectionBox() {
        console.log('Отмена рисования рамки выделения');
        
        // ВКЛЮЧАЕМ обратно все интерактивные элементы
        this.mapManager.map.behaviors.enable('scrollZoom');
        this.mapManager.map.behaviors.enable('dblClickZoom');
        this.mapManager.map.behaviors.enable('multiTouch');
        
        // Удаляем блокирующий оверлей
        if (this.blockingOverlay) {
            document.body.removeChild(this.blockingOverlay);
            this.blockingOverlay = null;
        }
        
        // Включаем драг точек (в режиме EDIT_POINTS)
        if (this.mode === this.MODES.EDIT_POINTS) {
            this.pointMarkers.forEach(marker => {
                if (marker) {
                    marker.options.set('draggable', true);
                }
            });
        }
        
        // Включаем драг полигонов (в режиме EDIT)
        if (this.mode === this.MODES.EDIT) {
            this.mapManager.polygonCollection.each(polygon => {
                polygon.options.set('draggable', true);
            });
        }
        
        // Удаляем рамку
        if (this.selectionBox) {
            document.body.removeChild(this.selectionBox);
            this.selectionBox = null;
        }
        
        this.isDrawingSelection = false;
        this.selectionStartPixel = null;
    }
    
    /**
     * Выходит из режима редактирования точек
     */
    exitPointEditMode() {
        // Сбрасываем стиль редактируемого полигона перед выходом
        if (this.editingPolygon) {
            const currentStyle = this.mapManager.styles[this.mapManager.currentMode];
            this.editingPolygon.options.set({
                strokeColor: currentStyle.strokeColor,
                strokeWidth: currentStyle.strokeWidth,
                fillOpacity: currentStyle.fillOpacity
            });
        }
        
        this.mode = this.MODES.EDIT;
        this.editingPolygon = null;
        this.selectedPoints = [];
        this.selectedPolygons = [];
        this.clearPointMarkers();
        
        // Включаем draggable для всех полигонов при возврате в EDIT
        this.mapManager.polygonCollection.each(polygon => {
            polygon.options.set('draggable', true);
        });
        
        this.updateUI();
        console.log('Выход из режима редактирования точек');
    }
    
    /**
     * Очищает выделение
     */
    clearSelection() {
        this.selectedPolygons = [];
        this.selectedPoints = [];
        this.editingPolygon = null;
        this.clearPointMarkers();
    }
    
    /**
     * Сбрасывает выбор полигонов (визуально и из массива)
     */
    clearPolygonSelection(force = false) {
        if (this.selectedPolygons.length === 0) return;
        
        // Не сбрасываем выбор, если идет перемещение полигона (кроме принудительного сброса)
        if (this.isDraggingPolygon && !force) {
            return;
        }
        
        // Возвращаем обычный стиль всем выбранным полигонам
        const currentStyle = this.mapManager.styles[this.mapManager.currentMode];
        this.selectedPolygons.forEach(polygon => {
            polygon.options.set({
                strokeColor: currentStyle.strokeColor,
                strokeWidth: currentStyle.strokeWidth,
                fillOpacity: currentStyle.fillOpacity
            });
        });
        
        // Очищаем массив
        this.selectedPolygons = [];
        
        this.updateUI();
    }
    
    /**
     * Очищает маркеры точек
     */
    clearPointMarkers() {
        this.pointMarkers.forEach(marker => {
            this.mapManager.map.geoObjects.remove(marker);
        });
        this.pointMarkers = [];
    }
    
    /**
     * Отменяет последнее действие
     */
    undo() {
        if (this.historyIndex >= 0) {
            console.log('Undo');
            // TODO: Реализация в следующих итерациях
            this.historyIndex--;
            this.updateUI();
        }
    }
    
    /**
     * Повторяет отмененное действие
     */
    redo() {
        if (this.historyIndex < this.history.length - 1) {
            console.log('Redo');
            // TODO: Реализация в следующих итерациях
            this.historyIndex++;
            this.updateUI();
        }
    }
    
    /**
     * Добавляет действие в историю
     */
    addToHistory(action) {
        // Удаляем все действия после текущего индекса
        this.history = this.history.slice(0, this.historyIndex + 1);
        
        // Добавляем новое действие
        this.history.push(action);
        
        // Ограничиваем размер истории
        if (this.history.length > this.maxHistorySize) {
            this.history.shift();
        } else {
            this.historyIndex++;
        }
        
        this.hasUnsavedChanges = true;
        this.updateUI();
    }
    
    /**
     * Устанавливает обработчик клика на полигоны
     */
    setupPolygonClickHandler() {
        this.polygonClickHandler = (polygon, event) => {
            if (this.mode === this.MODES.EDIT) {
                // В режиме EDIT - выбор полигона (не переход в EDIT_POINTS)
                const shiftKey = event && (event.originalEvent.shiftKey || false);
                this.selectPolygon(polygon, shiftKey);
            } else if (this.mode === this.MODES.EDIT_POINTS) {
                // В режиме EDIT_POINTS - переход к редактированию точек другого полигона
                // Только если кликнули на ДРУГОЙ полигон
                if (polygon !== this.editingPolygon) {
                    this.selectPolygonForEditing(polygon);
                }
            }
        };
        
        this.mapManager.setPolygonClickCallback(this.polygonClickHandler);
        
        // Добавляем обработчик двойного клика для перехода в EDIT_POINTS
        this.polygonDblClickHandler = (polygon, event) => {
            if (this.mode === this.MODES.EDIT) {
                console.log('Двойной клик на полигон → переход в EDIT_POINTS');
                this.selectPolygonForEditing(polygon);
            } else if (this.mode === this.MODES.EDIT_POINTS && polygon === this.editingPolygon) {
                // В режиме EDIT_POINTS добавляем точку по двойному клику
                console.log('Двойной клик в EDIT_POINTS → добавление точки');
                if (event && event.get) {
                    const coords = event.get('coords');
                    if (coords) {
                        this.addPointAtPosition(coords);
                    }
                }
            }
        };
        
        this.mapManager.setPolygonDblClickCallback(this.polygonDblClickHandler);
        
        // Устанавливаем callback для проверки, выбран ли полигон
        this.mapManager.setIsPolygonSelectedCallback((polygon) => {
            return this.selectedPolygons.includes(polygon);
        });
    }
    
    /**
     * Настраивает перемещение полигонов
     */
    setupPolygonDragging() {
        console.log('🔧 Настройка перемещения полигонов');
        
        // Включаем draggable для всех полигонов в режиме EDIT
        this.mapManager.polygonCollection.each(polygon => {
            polygon.options.set('draggable', true);
            
            // Проверяем, не добавлены ли уже обработчики
            const hasHandlers = polygon.properties.get('dragHandlersAdded');
            if (hasHandlers) {
                console.log('⏭️ Обработчики уже добавлены, пропускаем');
                return;
            }
            
            console.log('➕ Добавляем обработчики drag к полигону');
            
            // Обработчик начала перемещения
            polygon.events.add('dragstart', (e) => {
                if (this.mode !== this.MODES.EDIT) {
                    e.preventDefault();
                    return;
                }
                this.onPolygonDragStart(polygon, e);
            });
            
            // Обработчик перемещения
            polygon.events.add('drag', (e) => {
                if (this.mode !== this.MODES.EDIT) return;
                this.onPolygonDragging(polygon, e);
            });
            
            // Обработчик завершения перемещения
            polygon.events.add('dragend', (e) => {
                if (this.mode !== this.MODES.EDIT) return;
                this.onPolygonDragEnd(polygon, e);
            });
            
            // Отмечаем, что обработчики добавлены
            polygon.properties.set('dragHandlersAdded', true);
        });
        
        console.log(`✅ Настройка завершена. Всего полигонов: ${this.mapManager.polygonCollection.getLength()}`);
    }
    
    /**
     * Обработчик начала перемещения полигона
     */
    onPolygonDragStart(polygon, e) {
        this.isDraggingPolygon = true;
        
        console.log(`🔵 DRAGSTART: Выбрано полигонов: ${this.selectedPolygons.length}`);
        
        // Сохраняем начальные координаты перемещаемого полигона
        const coords = e.get('target').geometry.getCoordinates()[0][0];
        this.polygonDragStart = [...coords];
        
        // Если полигон не выбран, выбираем его
        if (!this.selectedPolygons.includes(polygon)) {
            console.log('⚠️ Перемещаемый полигон не был выбран, выбираем его');
            this.selectPolygon(polygon, false);
        }
        
        // Сохраняем начальные координаты ВСЕХ выбранных полигонов
        this.polygonsDragStartCoords = new Map();
        this.selectedPolygons.forEach(p => {
            const startCoords = p.geometry.getCoordinates()[0];
            // Делаем глубокую копию массива координат
            this.polygonsDragStartCoords.set(p, startCoords.map(coord => [...coord]));
        });
        
        console.log(`✅ Сохранены начальные координаты для ${this.polygonsDragStartCoords.size} полигонов`);
    }
    
    /**
     * Обработчик перемещения полигона
     */
    onPolygonDragging(polygon, e) {
        // Получаем текущие координаты первой точки перемещаемого полигона
        const currentCoords = e.get('target').geometry.getCoordinates()[0][0];
        
        // Вычисляем смещение от начальной позиции
        const dx = currentCoords[0] - this.polygonDragStart[0];
        const dy = currentCoords[1] - this.polygonDragStart[1];
        
        // Если есть множественный выбор, двигаем все выбранные полигоны
        if (this.selectedPolygons.length > 1) {
            this.selectedPolygons.forEach(p => {
                if (p !== polygon) {
                    // Берем начальные координаты этого полигона
                    const startCoords = this.polygonsDragStartCoords.get(p);
                    if (startCoords) {
                        // Применяем смещение к начальным координатам
                        const newCoords = startCoords.map(coord => [
                            coord[0] + dx,
                            coord[1] + dy
                        ]);
                        p.geometry.setCoordinates([newCoords]);
                    }
                }
            });
        }
    }
    
    /**
     * Обработчик завершения перемещения полигона
     */
    onPolygonDragEnd(polygon, e) {
        // Получаем финальные координаты
        const finalCoords = e.get('target').geometry.getCoordinates()[0][0];
        
        // Вычисляем общее смещение
        const dx = finalCoords[0] - this.polygonDragStart[0];
        const dy = finalCoords[1] - this.polygonDragStart[1];
        
        // Восстанавливаем розовую границу для всех выбранных полигонов
        this.selectedPolygons.forEach(p => {
            p.options.set({
                strokeColor: '#ff00b7',
                strokeWidth: 4,
                fillOpacity: 0.5
            });
        });
        
        // Сохраняем в историю
        this.saveToHistory({
            type: 'movePolygon',
            polygonIds: this.selectedPolygons.map(p => p.properties.get('feature').id),
            dx: dx,
            dy: dy
        });
        
        // Сбрасываем флаг с небольшой задержкой, чтобы избежать конфликта с click
        setTimeout(() => {
            this.isDraggingPolygon = false;
        }, 100);
        
        this.polygonDragStart = null;
        this.polygonsDragStartCoords = null;
        this.hasUnsavedChanges = true;
    }
    
    /**
     * Перемещает полигон на заданное смещение
     */
    movePolygon(polygon, dx, dy) {
        const coordinates = polygon.geometry.getCoordinates()[0];
        const newCoordinates = coordinates.map(coord => [
            coord[0] + dx,
            coord[1] + dy
        ]);
        polygon.geometry.setCoordinates([newCoordinates]);
    }
    
    /**
     * Устанавливает обработчик клика на пустую область карты
     */
    setupMapClickHandler() {
        this.mapClickHandler = () => {
            if (this.mode === this.MODES.EDIT_POINTS) {
                this.exitPointEditMode();
            } else if (this.mode === this.MODES.EDIT) {
                // Сбрасываем выбор полигонов при клике на пустую область
                this.clearPolygonSelection();
            }
        };
        
        this.mapManager.setMapClickCallback(this.mapClickHandler);
        
        // Добавляем обработчики для рамки выделения (Shift+драг)
        this.setupSelectionBox();
    }
    
    /**
     * Переключает режим рамки выделения
     */
    toggleBoxSelectMode() {
        if (this.mode !== this.MODES.EDIT_POINTS && this.mode !== this.MODES.EDIT) {
            console.log('Рамка выделения доступна только в режимах EDIT и EDIT_POINTS');
            return;
        }
        
        this.boxSelectMode = !this.boxSelectMode;
        
        if (this.boxSelectMode) {
            console.log('Режим рамки выделения ВКЛЮЧЕН');
            this.boxSelectBtn.classList.add('active');
            // Отключаем драг карты
            this.mapManager.map.behaviors.disable('drag');
            document.body.style.cursor = 'crosshair';
        } else {
            console.log('Режим рамки выделения ВЫКЛЮЧЕН');
            this.boxSelectBtn.classList.remove('active');
            // Включаем драг карты
            this.mapManager.map.behaviors.enable('drag');
            document.body.style.cursor = 'default';
        }
    }
    
    /**
     * Настраивает рамку выделения
     */
    setupSelectionBox() {
        // Создаем HTML элемент для рамки
        const mapContainer = document.getElementById('map');
        
        this.mapManager.map.events.add('mousedown', (e) => {
            if (!this.boxSelectMode) return;
            if (this.mode !== this.MODES.EDIT_POINTS && this.mode !== this.MODES.EDIT) return;
            
            e.preventDefault();
            e.stopPropagation();
            
            // Получаем пиксельные координаты
            const domEvent = e.get('domEvent').originalEvent;
            this.selectionStartPixel = [domEvent.clientX, domEvent.clientY];
            this.isDrawingSelection = true;
            
            // ОТКЛЮЧАЕМ все интерактивные элементы карты
            this.mapManager.map.behaviors.disable('scrollZoom');
            this.mapManager.map.behaviors.disable('dblClickZoom');
            this.mapManager.map.behaviors.disable('multiTouch');
            
            // БЛОКИРУЕМ ВСЕ события карты - создаем невидимый оверлей
            this.blockingOverlay = document.createElement('div');
            this.blockingOverlay.style.position = 'fixed';
            this.blockingOverlay.style.top = '0';
            this.blockingOverlay.style.left = '0';
            this.blockingOverlay.style.width = '100%';
            this.blockingOverlay.style.height = '100%';
            this.blockingOverlay.style.zIndex = '999'; // Ниже рамки (1000), но выше карты
            this.blockingOverlay.style.cursor = 'crosshair';
            this.blockingOverlay.style.backgroundColor = 'transparent';
            document.body.appendChild(this.blockingOverlay);
            
            // Отключаем драг точек (в режиме EDIT_POINTS)
            if (this.mode === this.MODES.EDIT_POINTS) {
                this.pointMarkers.forEach(marker => {
                    if (marker) {
                        marker.options.set('draggable', false);
                    }
                });
            }
            
            // Отключаем драг полигонов (в режиме EDIT)
            if (this.mode === this.MODES.EDIT) {
                this.mapManager.polygonCollection.each(polygon => {
                    polygon.options.set('draggable', false);
                });
            }
            
            // Создаем элемент рамки
            this.selectionBox = document.createElement('div');
            this.selectionBox.style.position = 'fixed';
            this.selectionBox.style.border = '2px dashed #4488ff';
            this.selectionBox.style.backgroundColor = 'rgba(68, 136, 255, 0.1)';
            this.selectionBox.style.pointerEvents = 'none';
            this.selectionBox.style.zIndex = '1000';
            document.body.appendChild(this.selectionBox);
            
            console.log('Начало рисования рамки выделения');
        });
        
        document.addEventListener('mousemove', (e) => {
            if (!this.isDrawingSelection || !this.selectionBox) return;
            
            const currentPixel = [e.clientX, e.clientY];
            this.updateSelectionBox(this.selectionStartPixel, currentPixel);
        });
        
        document.addEventListener('mouseup', (e) => {
            if (!this.isDrawingSelection) return;
            
            const endPixel = [e.clientX, e.clientY];
            
            // ВКЛЮЧАЕМ обратно все интерактивные элементы
            this.mapManager.map.behaviors.enable('scrollZoom');
            this.mapManager.map.behaviors.enable('dblClickZoom');
            this.mapManager.map.behaviors.enable('multiTouch');
            
            // Удаляем блокирующий оверлей
            if (this.blockingOverlay) {
                document.body.removeChild(this.blockingOverlay);
                this.blockingOverlay = null;
            }
            
            // Включаем драг точек (в режиме EDIT_POINTS)
            if (this.mode === this.MODES.EDIT_POINTS) {
                this.pointMarkers.forEach(marker => {
                    if (marker) {
                        marker.options.set('draggable', true);
                    }
                });
            }
            
            // Включаем драг полигонов (в режиме EDIT)
            if (this.mode === this.MODES.EDIT) {
                this.mapManager.polygonCollection.each(polygon => {
                    polygon.options.set('draggable', true);
                });
            }
            
            // Завершаем выбор
            this.finishSelectionBox(this.selectionStartPixel, endPixel);
            
            // Удаляем рамку
            if (this.selectionBox) {
                document.body.removeChild(this.selectionBox);
                this.selectionBox = null;
            }
            
            this.isDrawingSelection = false;
            this.selectionStartPixel = null;
        });
    }
    
    /**
     * Обновляет рамку выделения во время драга
     */
    updateSelectionBox(startPixel, endPixel) {
        if (!this.selectionBox) return;
        
        const left = Math.min(startPixel[0], endPixel[0]);
        const top = Math.min(startPixel[1], endPixel[1]);
        const width = Math.abs(endPixel[0] - startPixel[0]);
        const height = Math.abs(endPixel[1] - startPixel[1]);
        
        this.selectionBox.style.left = left + 'px';
        this.selectionBox.style.top = top + 'px';
        this.selectionBox.style.width = width + 'px';
        this.selectionBox.style.height = height + 'px';
    }
    
    /**
     * Завершает рисование рамки и выбирает точки/полигоны внутри
     */
    finishSelectionBox(startPixel, endPixel) {
        console.log('Завершение рисования рамки выделения');
        
        // В режиме EDIT выбираем полигоны
        if (this.mode === this.MODES.EDIT) {
            this.selectPolygonsInBox(startPixel, endPixel);
            return;
        }
        
        // В режиме EDIT_POINTS выбираем точки
        if (!this.editingPolygon) return;
        
        // Определяем границы рамки в пикселях
        const left = Math.min(startPixel[0], endPixel[0]);
        const right = Math.max(startPixel[0], endPixel[0]);
        const top = Math.min(startPixel[1], endPixel[1]);
        const bottom = Math.max(startPixel[1], endPixel[1]);
        
        // Находим точки внутри рамки
        const selectedIndices = [];
        
        this.pointMarkers.forEach((marker, index) => {
            if (!marker) return;
            
            // Получаем пиксельные координаты маркера
            const coords = marker.geometry.getCoordinates();
            const pixelCoords = this.mapManager.map.converter.globalToPage(
                this.mapManager.map.options.get('projection').toGlobalPixels(coords, this.mapManager.map.getZoom())
            );
            
            // Проверяем, попадает ли точка в рамку
            if (pixelCoords[0] >= left && pixelCoords[0] <= right &&
                pixelCoords[1] >= top && pixelCoords[1] <= bottom) {
                selectedIndices.push(index);
            }
        });
        
        console.log(`Выбрано ${selectedIndices.length} точек в рамке`);
        
        // Обновляем выбор
        if (selectedIndices.length > 0) {
            this.selectedPoints = selectedIndices;
            
            // Обновляем визуальное выделение
            this.pointMarkers.forEach((marker, index) => {
                if (marker) {
                    if (selectedIndices.includes(index)) {
                        // Выделяем синим
                        marker.options.set('iconImageHref', 'data:image/svg+xml;base64,' + btoa(`
                            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20">
                                <circle cx="10" cy="10" r="7" fill="#4488ff" fill-opacity="0.9" stroke="#0044cc" stroke-width="2"/>
                            </svg>
                        `));
                    } else {
                        // Обычный цвет
                        marker.options.set('iconImageHref', 'data:image/svg+xml;base64,' + btoa(`
                            <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20">
                                <circle cx="10" cy="10" r="7" fill="#f5f5f5" fill-opacity="0.8" stroke="#999999" stroke-width="1.5"/>
                            </svg>
                        `));
                    }
                }
            });
        }
        
        // Автоматически выключаем режим после выбора
        this.toggleBoxSelectMode();
    }
    
    /**
     * Выбирает полигоны внутри рамки
     */
    selectPolygonsInBox(startPixel, endPixel) {
        console.log('Выбор полигонов в рамке');
        
        // Определяем границы рамки в пикселях
        const left = Math.min(startPixel[0], endPixel[0]);
        const right = Math.max(startPixel[0], endPixel[0]);
        const top = Math.min(startPixel[1], endPixel[1]);
        const bottom = Math.max(startPixel[1], endPixel[1]);
        
        // Сбрасываем предыдущий выбор (принудительно)
        this.clearPolygonSelection(true);
        
        // Находим полигоны, которые попадают в рамку
        const selectedPolygons = [];
        
        this.mapManager.polygonCollection.each(polygon => {
            // Получаем координаты полигона
            const coordinates = polygon.geometry.getCoordinates()[0];
            
            // Проверяем, попадает ли хотя бы одна точка полигона в рамку
            let isInside = false;
            for (const coord of coordinates) {
                const pixelCoords = this.mapManager.map.converter.globalToPage(
                    this.mapManager.map.options.get('projection').toGlobalPixels(coord, this.mapManager.map.getZoom())
                );
                
                if (pixelCoords[0] >= left && pixelCoords[0] <= right &&
                    pixelCoords[1] >= top && pixelCoords[1] <= bottom) {
                    isInside = true;
                    break;
                }
            }
            
            if (isInside) {
                selectedPolygons.push(polygon);
            }
        });
        
        console.log(`Выбрано ${selectedPolygons.length} полигонов в рамке`);
        
        // Выделяем найденные полигоны
        selectedPolygons.forEach(polygon => {
            this.selectedPolygons.push(polygon);
            polygon.options.set({
                strokeColor: '#ff00b7',
                strokeWidth: 4,
                fillOpacity: 0.5
            });
        });
        
        // Автоматически выключаем режим после выбора
        this.toggleBoxSelectMode();
        
        this.updateUI();
    }
    
    /**
     * Выбирает полигон в режиме EDIT (без перехода в EDIT_POINTS)
     */
    selectPolygon(polygon, multiSelect = false) {
        if (multiSelect) {
            // Множественный выбор (Shift+клик)
            const index = this.selectedPolygons.indexOf(polygon);
            
            if (index !== -1) {
                // Полигон уже выбран - снимаем выделение
                console.log('Полигон снят с выделения');
                this.selectedPolygons.splice(index, 1);
                
                // Возвращаем обычный стиль
                const currentStyle = this.mapManager.styles[this.mapManager.currentMode];
                polygon.options.set({
                    strokeColor: currentStyle.strokeColor,
                    strokeWidth: currentStyle.strokeWidth,
                    fillOpacity: currentStyle.fillOpacity
                });
            } else {
                // Добавляем полигон к выбранным
                console.log('Полигон добавлен к выбранным');
                this.selectedPolygons.push(polygon);
                
                // Выделяем розовым цветом (как при ховере)
                polygon.options.set({
                    strokeColor: '#ff00b7',
                    strokeWidth: 4,
                    fillOpacity: 0.5
                });
            }
            
            console.log(`Выбрано полигонов: ${this.selectedPolygons.length}`);
        } else {
            // Одиночный выбор - снимаем выделение со всех предыдущих
            console.log('Полигон выбран (одиночный выбор)');
            
            // Снимаем выделение со всех полигонов
            const currentStyle = this.mapManager.styles[this.mapManager.currentMode];
            this.selectedPolygons.forEach(p => {
                p.options.set({
                    strokeColor: currentStyle.strokeColor,
                    strokeWidth: currentStyle.strokeWidth,
                    fillOpacity: currentStyle.fillOpacity
                });
            });
            
            // Выделяем новый полигон розовым цветом (как при ховере)
            this.selectedPolygons = [polygon];
            polygon.options.set({
                strokeColor: '#ff00b7',
                strokeWidth: 4,
                fillOpacity: 0.5
            });
        }
        
        this.updateUI();
    }
    
    /**
     * Выбирает полигон для редактирования точек
     */
    selectPolygonForEditing(polygon) {
        console.log('Полигон выбран для редактирования точек');
        
        // Если уже редактируем другой полигон, очищаем его точки и сбрасываем стиль
        if (this.editingPolygon && this.editingPolygon !== polygon) {
            this.clearPointMarkers();
            
            // Сбрасываем стиль предыдущего полигона
            const currentStyle = this.mapManager.styles[this.mapManager.currentMode];
            this.editingPolygon.options.set({
                strokeColor: currentStyle.strokeColor,
                strokeWidth: currentStyle.strokeWidth,
                fillOpacity: currentStyle.fillOpacity
            });
        }
        
        // Переходим в режим редактирования точек
        this.mode = this.MODES.EDIT_POINTS;
        this.editingPolygon = polygon;
        this.selectedPolygons = [polygon];
        
        // Устанавливаем розовую подсветку для нового полигона
        polygon.options.set({
            strokeColor: '#ff00b7',
            strokeWidth: 4,
            fillOpacity: 0.5
        });
        
        // Отключаем draggable для всех полигонов в режиме EDIT_POINTS
        this.mapManager.polygonCollection.each(p => {
            p.options.set('draggable', false);
        });
        
        // Показываем точки полигона
        this.showPolygonPoints(polygon);
        
        this.updateUI();
    }
    
    /**
     * Показывает точки полигона
     */
    showPolygonPoints(polygon) {
        // Очищаем предыдущие маркеры
        this.clearPointMarkers();
        
        // Получаем координаты полигона
        const coordinates = polygon.geometry.getCoordinates()[0];
        
        // В GeoJSON полигоны замкнуты: первая точка == последняя точка
        // НЕ показываем последнюю точку, так как она дубликат первой
        // Показываем только уникальные точки (все кроме последней)
        const uniquePointsCount = coordinates.length - 1;
        
        for (let index = 0; index < uniquePointsCount; index++) {
            const coord = coordinates[index];
            const marker = this.createPointMarker(coord, index, uniquePointsCount);
            this.pointMarkers.push(marker);
            this.mapManager.map.geoObjects.add(marker);
        }
        
        console.log(`Показано ${uniquePointsCount} уникальных точек полигона (последняя точка скрыта, т.к. дубликат первой)`);
    }
    
    /**
     * Создает маркер для точки полигона
     */
    createPointMarker(coords, index, totalPoints) {
        const marker = new ymaps.Placemark(coords, {
            hintContent: `Точка ${index} [${coords[0].toFixed(6)}, ${coords[1].toFixed(6)}]`
        }, {
            iconLayout: 'default#image',
            iconImageHref: 'data:image/svg+xml;base64,' + btoa(`
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20">
                    <circle cx="10" cy="10" r="7" fill="#f5f5f5" fill-opacity="0.8" stroke="#999999" stroke-width="1.5"/>
                </svg>
            `),
            iconImageSize: [20, 20],
            iconImageOffset: [-10, -10],
            draggable: true,
            cursor: 'move'
        });
        
        // Сохраняем индекс точки
        marker.properties.set('pointIndex', index);
        
        // Обработчик клика на точку (для выбора)
        marker.events.add('click', (e) => {
            e.preventDefault();
            const ctrlKey = e.get('domEvent').originalEvent.ctrlKey || e.get('domEvent').originalEvent.metaKey;
            this.selectPoint(marker, index, ctrlKey);
        });
        
        // Обработчик перемещения точки в реальном времени
        marker.events.add('drag', () => {
            this.onPointDragging(marker, index);
        });
        
        // Обработчик завершения перемещения точки
        marker.events.add('dragend', () => {
            this.onPointDragged(marker, index);
        });
        
        return marker;
    }
    
    /**
     * Обработчик перемещения точки в реальном времени (во время драга)
     */
    onPointDragging(marker, pointIndex) {
        // Получаем текущие координаты точки
        const newCoords = marker.geometry.getCoordinates();
        
        // Получаем координаты полигона
        const coordinates = this.editingPolygon.geometry.getCoordinates()[0];
        const lastIndex = coordinates.length - 1;
        
        // Если это первый вызов drag для этой точки, сохраняем начальную позицию
        if (!marker.properties.get('dragStartCoords')) {
            marker.properties.set('dragStartCoords', [...newCoords]);
        }
        
        // Вычисляем смещение
        const startCoords = marker.properties.get('dragStartCoords');
        const dx = newCoords[0] - startCoords[0];
        const dy = newCoords[1] - startCoords[1];
        
        // Проверяем, является ли эта точка частью множественного выбора
        const isMultipleSelection = this.selectedPoints.length > 1 && this.selectedPoints.includes(pointIndex);
        
        if (isMultipleSelection) {
            // Групповое перемещение: двигаем все выбранные точки
            this.selectedPoints.forEach(idx => {
                if (idx !== pointIndex) {
                    // Получаем начальные координаты этой точки
                    const otherMarker = this.pointMarkers[idx];
                    if (!otherMarker) return;
                    
                    if (!otherMarker.properties.get('dragStartCoords')) {
                        const currentCoords = coordinates[idx];
                        otherMarker.properties.set('dragStartCoords', [...currentCoords]);
                    }
                    
                    const otherStartCoords = otherMarker.properties.get('dragStartCoords');
                    const newOtherCoords = [
                        otherStartCoords[0] + dx,
                        otherStartCoords[1] + dy
                    ];
                    
                    // Обновляем координаты в массиве
                    coordinates[idx] = newOtherCoords;
                    
                    // Перемещаем маркер визуально
                    otherMarker.geometry.setCoordinates(newOtherCoords);
                }
            });
        }
        
        // Обновляем координату перетаскиваемой точки
        coordinates[pointIndex] = newCoords;
        
        // Синхронизируем последнюю точку (замыкание) с первой
        // НО только если двигаем точку 0 (перемещаемая точка)
        // Если точка 0 в выборе, но мы двигаем другую точку, то точка 0 уже обновлена в групповом перемещении выше
        if (pointIndex === 0 || (isMultipleSelection && this.selectedPoints.includes(0))) {
            coordinates[lastIndex] = coordinates[0];
        }
        
        // Применяем новые координаты к полигону
        this.editingPolygon.geometry.setCoordinates([coordinates]);
    }
    
    /**
     * Обработчик завершения перемещения точки
     */
    onPointDragged(marker, pointIndex) {
        const isMultipleSelection = this.selectedPoints.length > 1 && this.selectedPoints.includes(pointIndex);
        
        if (isMultipleSelection) {
            console.log(`Групповое перемещение ${this.selectedPoints.length} точек завершено`);
        } else {
            console.log(`Точка ${pointIndex} перемещена`);
        }
        
        // Очищаем dragStartCoords для всех маркеров
        this.pointMarkers.forEach(m => {
            if (m) {
                m.properties.set('dragStartCoords', null);
            }
        });
        
        // Координаты уже обновлены в onPointDragging
        // Здесь только применяем финальное состояние
        const coordinates = this.editingPolygon.geometry.getCoordinates()[0];
        const lastIndex = coordinates.length - 1;
        const newCoords = marker.geometry.getCoordinates();
        
        // Если было групповое перемещение, координаты уже синхронизированы
        // Если было одиночное перемещение, нужно синхронизировать первую и последнюю точки
        if (!isMultipleSelection) {
            coordinates[pointIndex] = newCoords;
            
            // Синхронизируем последнюю точку (замыкание) с первой
            if (pointIndex === 0) {
                coordinates[lastIndex] = newCoords;
                console.log(`Синхронизация: точка 0 → точка ${lastIndex} (замыкание)`);
            }
            
            // Применяем новые координаты к полигону
            this.editingPolygon.geometry.setCoordinates([coordinates]);
        }
        // Для группового перемещения координаты уже применены в onPointDragging
        
        // Сохраняем текущий выбор точек
        const selectedPointsBackup = [...this.selectedPoints];
        
        // ПЕРЕСОЗДАЕМ все маркеры заново (это надежнее, чем пытаться обновить)
        this.showPolygonPoints(this.editingPolygon);
        
        // Восстанавливаем выбор точек и их визуальное выделение
        if (selectedPointsBackup.length > 0) {
            this.selectedPoints = selectedPointsBackup;
            
            // Обновляем визуальное выделение
            this.pointMarkers.forEach((marker, index) => {
                if (marker && selectedPointsBackup.includes(index)) {
                    marker.options.set('iconImageHref', 'data:image/svg+xml;base64,' + btoa(`
                        <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 20 20">
                            <circle cx="10" cy="10" r="7" fill="#4488ff" fill-opacity="0.9" stroke="#0044cc" stroke-width="2"/>
                        </svg>
                    `));
                }
            });
            
            console.log(`Восстановлено выделение ${selectedPointsBackup.length} точек`);
        }
        
        // Сохраняем в историю
        this.saveToHistory({
            type: 'movePoint',
            polygonId: this.editingPolygon.properties.get('feature').id,
            pointIndex: pointIndex,
            newCoords: [...newCoords]
        });
        
        this.hasUnsavedChanges = true;
        this.updateUI();
    }
    
    /**
     * Получает координаты полигона
     */
    getPolygonCoordinates() {
        if (!this.editingPolygon) return [];
        return this.editingPolygon.geometry.getCoordinates()[0];
    }
    
    /**
     * Сохраняет действие в историю изменений
     */
    saveToHistory(action) {
        // Удаляем все действия после текущей позиции (если делали undo)
        this.history = this.history.slice(0, this.historyIndex + 1);
        
        // Добавляем новое действие
        this.history.push(action);
        this.historyIndex++;
        
        // Ограничиваем размер истории
        if (this.history.length > this.maxHistorySize) {
            this.history.shift();
            this.historyIndex--;
        }
        
        console.log('Сохранено в историю:', action.type, 'История:', this.history.length);
    }
    
    /**
     * Обновляет UI в зависимости от режима
     */
    updateUI() {
        const isViewMode = this.mode === this.MODES.VIEW;
        const isEditMode = this.mode === this.MODES.EDIT;
        const isEditPointsMode = this.mode === this.MODES.EDIT_POINTS;
        
        // Кнопка редактировать - всегда активна, меняет только подсветку
        this.editBtn.classList.toggle('active', !isViewMode);
        
        // Остальные кнопки disabled в режиме просмотра
        this.newPolygonBtn.disabled = isViewMode || this.mode !== this.MODES.EDIT;
        
        // Кнопка рамки выделения - в EDIT и EDIT_POINTS
        this.boxSelectBtn.disabled = !isEditMode && !isEditPointsMode;
        
        // Кнопка Delete:
        // - В EDIT: активна если есть выбранные полигоны
        // - В EDIT_POINTS: всегда активна (можно удалить точки или весь полигон)
        if (isEditPointsMode) {
            this.deleteBtn.disabled = false;
            this.deleteBtn.title = this.selectedPoints.length > 0 
                ? 'Удалить точки (Delete) или весь полигон (Shift+Delete)' 
                : 'Удалить весь полигон (Shift+Delete)';
        } else {
            this.deleteBtn.disabled = isViewMode || (this.selectedPolygons.length === 0 && this.selectedPoints.length === 0);
            this.deleteBtn.title = 'Удалить (Delete)';
        }
        
        this.saveBtn.disabled = isViewMode || !this.hasUnsavedChanges;
        this.cancelBtn.disabled = isViewMode;
        
        // Анимация для кнопки сохранения
        this.saveBtn.classList.toggle('has-changes', this.hasUnsavedChanges && !isViewMode);
        
        // Обновляем курсор карты
        const mapContainer = document.getElementById('map');
        mapContainer.style.cursor = this.mode === this.MODES.DRAW ? 'crosshair' : 'default';
    }
}
