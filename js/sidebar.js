/**
 * Модуль для управления боковой панелью и фильтрами
 */
class SidebarManager {
    constructor() {
        this.sidebar = document.getElementById('sidebar');
        this.resizer = document.getElementById('resizer');
        this.sidebarToggle = document.getElementById('sidebar-toggle');
        this.isResizing = false;
        this.isCollapsed = false;
        this.resizeThrottle = null;
        
        // Элементы фильтров
        this.cityFilter = document.getElementById('cityFilter');
        this.citySuggestions = document.getElementById('citySuggestions');
        this.pentagonFilter = document.getElementById('pentagonFilter');
        this.pentagonSuggestions = document.getElementById('pentagonSuggestions');
        this.selectedPentagonsContainer = document.getElementById('selectedPentagons');
        this.selectAllPentagonsBtn = document.getElementById('selectAllPentagons');
        this.clearPentagonsBtn = document.getElementById('clearPentagons');
        this.showPentagons = document.getElementById('showPentagons');
        
        // Данные для автосаджеста
        this.allCities = [];
        this.selectedCity = '';
        this.allPentagonIds = [];
        this.selectedPentagonIds = [];
        
        // Кнопки
        this.resetFilters = document.getElementById('resetFilters');
        
        // Режим просмотра
        this.viewModeSelect = document.getElementById('viewModeSelect');
        
        this.initEventListeners();
    }

    /**
     * Инициализирует обработчики событий
     */
    initEventListeners() {
        // Изменение размера сайдбара
        this.resizer.addEventListener('mousedown', (e) => this.startResize(e));
        document.addEventListener('mousemove', (e) => this.resize(e));
        document.addEventListener('mouseup', () => this.stopResize());
        
        // Сворачивание/разворачивание сайдбара
        this.sidebarToggle.addEventListener('click', () => this.toggleSidebar());
        
        // Кнопка сброса фильтров
        this.resetFilters.addEventListener('click', () => this.resetAllFilters());
        
        // Кнопки управления пентагонами
        this.selectAllPentagonsBtn.addEventListener('click', () => {
            this.selectAllPentagons();
        });
        
        this.clearPentagonsBtn.addEventListener('click', () => {
            this.clearAllPentagons();
        });
    }

    /**
     * Начинает изменение размера сайдбара
     */
    startResize(e) {
        this.isResizing = true;
        this.sidebar.classList.add('resizing');
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';
    }

    /**
     * Изменяет размер сайдбара
     */
    resize(e) {
        if (!this.isResizing || this.isCollapsed) return;
        
        const newWidth = e.clientX;
        const minWidth = 300;
        const maxWidth = 800;
        
        if (newWidth >= minWidth && newWidth <= maxWidth) {
            this.sidebar.style.width = newWidth + 'px';
            
            // Throttle обновления карты для плавности
            if (this.resizeThrottle) {
                clearTimeout(this.resizeThrottle);
            }
            this.resizeThrottle = setTimeout(() => {
                if (window.app && window.app.mapManager) {
                    window.app.mapManager.updateSize();
                }
            }, 50);
        }
    }

    /**
     * Останавливает изменение размера сайдбара
     */
    stopResize() {
        if (this.isResizing) {
            this.isResizing = false;
            this.sidebar.classList.remove('resizing');
            document.body.style.cursor = '';
            document.body.style.userSelect = '';
            // Финальное обновление карты
            if (window.app && window.app.mapManager) {
                window.app.mapManager.updateSize();
            }
        }
    }

    /**
     * Сворачивает/разворачивает сайдбар
     */
    toggleSidebar() {
        this.isCollapsed = !this.isCollapsed;
        
        if (this.isCollapsed) {
            this.sidebar.classList.add('collapsed');
            this.sidebarToggle.title = 'Показать панель';
        } else {
            this.sidebar.classList.remove('collapsed');
            this.sidebarToggle.title = 'Скрыть панель';
        }
        
        // Обновляем размер карты после анимации
        setTimeout(() => {
            if (window.app && window.app.mapManager) {
                window.app.mapManager.updateSize();
            }
        }, 50);
    }

    /**
     * Заполняет фильтр городов
     */
    populateCityFilter(cities) {
        this.allCities = cities;
        this.setupCityAutocomplete();
    }
    
    /**
     * Настраивает автосаджест для городов
     */
    setupCityAutocomplete() {
        // Обработчик ввода
        this.cityFilter.addEventListener('input', (e) => {
            const value = e.target.value.trim().toLowerCase();
            
            if (!value) {
                this.citySuggestions.classList.remove('show');
                this.selectedCity = '';
                if (window.app) {
                    window.app.applyFilters();
                }
                return;
            }
            
            // Фильтруем подсказки
            const filtered = this.allCities.filter(city => 
                city.toLowerCase().includes(value)
            );
            
            this.showCitySuggestions(filtered);
        });
        
        // Закрываем подсказки при клике вне
        document.addEventListener('click', (e) => {
            if (!this.cityFilter.contains(e.target) && !this.citySuggestions.contains(e.target)) {
                this.citySuggestions.classList.remove('show');
            }
        });
    }
    
    /**
     * Показывает подсказки городов
     */
    showCitySuggestions(suggestions) {
        if (suggestions.length === 0) {
            this.citySuggestions.classList.remove('show');
            return;
        }
        
        this.citySuggestions.innerHTML = '';
        suggestions.forEach(city => {
            const item = document.createElement('div');
            item.className = 'suggestion-item';
            item.textContent = city;
            item.addEventListener('click', () => {
                this.cityFilter.value = city;
                this.selectedCity = city;
                this.citySuggestions.classList.remove('show');
                if (window.app) {
                    window.app.applyFilters();
                }
            });
            this.citySuggestions.appendChild(item);
        });
        
        this.citySuggestions.classList.add('show');
    }

    /**
     * Заполняет фильтр пентагонов
     */
    populatePentagonFilter(pentagonIds) {
        this.allPentagonIds = pentagonIds;
        this.setupPentagonAutocomplete();
    }
    
    /**
     * Настраивает автосаджест для пентагонов
     */
    setupPentagonAutocomplete() {
        // Обработчик ввода
        this.pentagonFilter.addEventListener('input', (e) => {
            const value = e.target.value.trim().toLowerCase();
            
            if (!value) {
                this.pentagonSuggestions.classList.remove('show');
                return;
            }
            
            // Фильтруем подсказки
            const filtered = this.allPentagonIds.filter(id => 
                id.toLowerCase().includes(value) && !this.selectedPentagonIds.includes(id)
            );
            
            this.showSuggestions(filtered);
        });
        
        // Закрываем подсказки при клике вне
        document.addEventListener('click', (e) => {
            if (!this.pentagonFilter.contains(e.target) && !this.pentagonSuggestions.contains(e.target)) {
                this.pentagonSuggestions.classList.remove('show');
            }
        });
    }
    
    /**
     * Показывает подсказки
     */
    showSuggestions(suggestions) {
        if (suggestions.length === 0) {
            this.pentagonSuggestions.classList.remove('show');
            return;
        }
        
        this.pentagonSuggestions.innerHTML = '';
        suggestions.forEach(id => {
            const item = document.createElement('div');
            item.className = 'suggestion-item';
            item.textContent = id;
            item.addEventListener('click', () => {
                this.addPentagonTag(id);
                this.pentagonFilter.value = '';
                this.pentagonSuggestions.classList.remove('show');
            });
            this.pentagonSuggestions.appendChild(item);
        });
        
        this.pentagonSuggestions.classList.add('show');
    }
    
    /**
     * Добавляет тег пентагона
     */
    addPentagonTag(id) {
        if (this.selectedPentagonIds.includes(id)) return;
        
        this.selectedPentagonIds.push(id);
        this.renderPentagonTags();
        
        // Триггерим изменение фильтра
        if (window.app) {
            window.app.applyFilters();
        }
    }
    
    /**
     * Удаляет тег пентагона
     */
    removePentagonTag(id) {
        this.selectedPentagonIds = this.selectedPentagonIds.filter(pentId => pentId !== id);
        this.renderPentagonTags();
        
        // Триггерим изменение фильтра
        if (window.app) {
            window.app.applyFilters();
        }
    }
    
    /**
     * Отрисовывает теги пентагонов
     */
    renderPentagonTags() {
        this.selectedPentagonsContainer.innerHTML = '';
        
        this.selectedPentagonIds.forEach(id => {
            const tag = document.createElement('div');
            tag.className = 'tag';
            tag.innerHTML = `
                <span>${id}</span>
                <span class="tag-remove" data-id="${id}">×</span>
            `;
            
            tag.querySelector('.tag-remove').addEventListener('click', () => {
                this.removePentagonTag(id);
            });
            
            this.selectedPentagonsContainer.appendChild(tag);
        });
    }

    /**
     * Выбирает все пентагоны
     */
    selectAllPentagons() {
        this.selectedPentagonIds = [...this.allPentagonIds];
        this.renderPentagonTags();
        
        if (window.app) {
            window.app.applyFilters();
        }
    }
    
    /**
     * Очищает все выбранные пентагоны
     */
    clearAllPentagons() {
        this.selectedPentagonIds = [];
        this.renderPentagonTags();
        
        if (window.app) {
            window.app.applyFilters();
        }
    }

    /**
     * Получает текущие фильтры
     */
    getFilters() {
        return {
            city: this.cityFilter.value,
            pentagonIds: this.selectedPentagonIds // Теперь массив
        };
    }

    /**
     * Получает текущий режим просмотра
     */
    getViewMode() {
        return this.viewModeSelect ? this.viewModeSelect.value : 'before';
    }

    /**
     * Проверяет, нужно ли показывать пентагоны
     */
    shouldShowPentagons() {
        return this.showPentagons.checked;
    }

    /**
     * Сбрасывает все фильтры
     */
    resetAllFilters() {
        this.cityFilter.value = '';
        this.selectedCity = '';
        this.pentagonFilter.value = '';
        this.selectedPentagonIds = [];
        this.renderPentagonTags();
        this.citySuggestions.classList.remove('show');
        this.pentagonSuggestions.classList.remove('show');
        
        // Триггерим событие изменения для обновления карты
        if (window.app) {
            window.app.applyFilters();
        }
    }


    /**
     * Добавляет обработчик изменения режима просмотра
     */
    onViewModeChange(callback) {
        if (this.viewModeSelect) {
            this.viewModeSelect.addEventListener('change', () => {
                callback(this.getViewMode());
            });
        }
    }

    /**
     * Добавляет обработчик изменения фильтров
     */
    onFilterChange(callback) {
        // City filter теперь работает через автосаджест, callback вызывается в showCitySuggestions
        // Pentagon filter теперь работает через теги, callback вызывается в addPentagonTag/removePentagonTag
    }

    /**
     * Добавляет обработчик изменения чекбокса пентагонов
     */
    onPentagonsToggle(callback) {
        this.showPentagons.addEventListener('change', () => {
            callback(this.shouldShowPentagons());
        });
    }

    /**
     * Показывает индикатор загрузки
     */
    showLoading() {
        const loadingIndicator = document.getElementById('loading-indicator');
        if (loadingIndicator) {
            loadingIndicator.classList.remove('hidden');
        }
    }

    /**
     * Скрывает индикатор загрузки
     */
    hideLoading() {
        const loadingIndicator = document.getElementById('loading-indicator');
        if (loadingIndicator) {
            loadingIndicator.classList.add('hidden');
        }
    }

    /**
     * Показывает сообщение об ошибке
     */
    showError(message) {
        alert(`Ошибка: ${message}`);
    }
}
