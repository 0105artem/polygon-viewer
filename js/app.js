/**
 * Главный модуль приложения
 */
class PolygonViewerApp {
    constructor() {
        this.dataLoader = new DataLoader();
        this.mapManager = new MapManager();
        this.sidebarManager = new SidebarManager();
        this.editorManager = null; // Будет инициализирован после загрузки карты
        
        this.currentMode = 'before';
        this.currentFilters = {};
    }

    /**
     * Инициализирует приложение
     */
    async init() {
        try {
            console.log('Инициализация приложения...');
            
            // Показываем индикатор загрузки
            this.sidebarManager.showLoading();
            
            // Инициализируем карту
            await this.mapManager.init();
            console.log('Карта инициализирована');
            
            // Инициализируем редактор
            this.editorManager = new EditorManager(this.mapManager);
            console.log('Редактор инициализирован');
            
            // Загружаем данные
            await this.dataLoader.loadAll();
            console.log('Данные загружены');
            
            // Заполняем фильтры
            this.populateFilters();
            
            // Настраиваем обработчики событий
            this.setupEventHandlers();
            
            // Отображаем начальные данные
            this.updateView();
            
            // Центрируем карту на полигонах при первой загрузке
            this.mapManager.fitBounds();
            
            // Скрываем индикатор загрузки
            this.sidebarManager.hideLoading();
            
            console.log('Приложение готово к работе');
        } catch (error) {
            console.error('Ошибка инициализации приложения:', error);
            this.sidebarManager.hideLoading();
            this.sidebarManager.showError('Не удалось загрузить данные. Проверьте консоль для деталей.');
        }
    }

    /**
     * Заполняет фильтры данными
     */
    populateFilters() {
        const cities = this.dataLoader.getCities();
        const pentagonIds = this.dataLoader.getPentagonIds();
        
        this.sidebarManager.populateCityFilter(cities);
        this.sidebarManager.populatePentagonFilter(pentagonIds);
    }

    /**
     * Настраивает обработчики событий
     */
    setupEventHandlers() {
        // Изменение режима просмотра
        this.sidebarManager.onViewModeChange((mode) => {
            this.currentMode = mode;
            
            // Если в режиме EDIT_POINTS, выходим в EDIT при смене режима
            // ВАЖНО: делаем это ДО updateView, чтобы режим уже был EDIT
            if (this.editorManager && this.editorManager.mode === this.editorManager.MODES.EDIT_POINTS) {
                this.editorManager.exitPointEditMode();
            }
            
            this.updateView();
        });
        
        // Изменение фильтров
        this.sidebarManager.onFilterChange(() => {
            this.applyFilters();
        });
        
        // Переключение отображения пентагонов
        this.sidebarManager.onPentagonsToggle((show) => {
            if (show) {
                this.displayPentagons();
            } else {
                this.mapManager.togglePentagons(false);
            }
        });
    }

    /**
     * Обновляет отображение в зависимости от режима (без центрирования)
     */
    updateView() {
        const filters = this.sidebarManager.getFilters();
        this.currentFilters = filters;
        
        const data = this.dataLoader.getPolygonsForMode(this.currentMode, filters);
        this.mapManager.displayPolygons(data, this.currentMode, false);
        
        // Если в режиме EDIT, восстанавливаем draggable и обработчики
        if (this.editorManager && this.editorManager.mode === this.editorManager.MODES.EDIT) {
            this.editorManager.setupPolygonDragging();
        }
        
        // Отображаем пентагоны если нужно
        if (this.sidebarManager.shouldShowPentagons()) {
            this.displayPentagons();
        }
    }

    /**
     * Применяет фильтры (с центрированием)
     */
    applyFilters() {
        const filters = this.sidebarManager.getFilters();
        this.currentFilters = filters;
        
        const data = this.dataLoader.getPolygonsForMode(this.currentMode, filters);
        this.mapManager.displayPolygons(data, this.currentMode, true);
        
        // Если в режиме EDIT, восстанавливаем draggable и обработчики
        if (this.editorManager && this.editorManager.mode === this.editorManager.MODES.EDIT) {
            this.editorManager.setupPolygonDragging();
        }
        
        // Отображаем пентагоны если нужно
        if (this.sidebarManager.shouldShowPentagons()) {
            this.displayPentagons();
        }
    }

    /**
     * Отображает границы пентагонов
     */
    displayPentagons() {
        const filters = this.sidebarManager.getFilters();
        const pentagons = this.dataLoader.getPentagons(filters);
        this.mapManager.displayPentagons(pentagons);
    }


    /**
     * Фокусируется на полигоне по ID
     */
    focusOnPolygon(polygonId) {
        this.mapManager.focusOnPolygon(polygonId);
    }
}

// Глобальная переменная для доступа к приложению
let app;

// Инициализация приложения при загрузке страницы
document.addEventListener('DOMContentLoaded', async () => {
    try {
        // Ждем загрузки Яндекс.Карт API
        console.log('Ожидание загрузки Яндекс.Карт API...');
        await window.ymapsLoadPromise;
        console.log('Яндекс.Карты API загружен успешно');
        
        // Инициализируем приложение
        app = new PolygonViewerApp();
        window.app = app; // Делаем доступным глобально
        await app.init();
    } catch (error) {
        console.error('Ошибка инициализации приложения:', error);
        
        // Показываем ошибку пользователю
        const loadingIndicator = document.getElementById('loading-indicator');
        if (loadingIndicator) {
            loadingIndicator.innerHTML = `
                <div class="alert alert-danger" role="alert">
                    <h5>Ошибка загрузки</h5>
                    <p>${error.message}</p>
                    <p class="mb-0">Проверьте API ключ в файле <code>js/config.js</code></p>
                </div>
            `;
        }
    }
});
