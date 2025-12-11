/**
 * Модуль для работы с Яндекс Картами и отображения полигонов
 */
class MapManager {
    constructor() {
        this.map = null;
        this.polygonCollection = null;
        this.pentagonCollection = null;
        this.currentMode = 'before';
        this.pentagonsVisible = false; // Флаг видимости пентагонов
        this.highlightedPolygon = null;
        this.balloonsEnabled = true; // Флаг для включения/выключения попапов
        this.polygonClickCallback = null; // Callback для клика на полигон в режиме редактирования
        this.polygonDblClickCallback = null; // Callback для двойного клика на полигон
        this.mapClickCallback = null; // Callback для клика на пустую область карты
        this.isPolygonSelectedCallback = null; // Callback для проверки, выбран ли полигон
        
        // Стили для полигонов
        this.styles = {
            before: {
                fillColor: '#3388ff',
                strokeColor: '#3388ff',
                strokeWidth: 2,
                fillOpacity: 0.2,
                strokeOpacity: 0.9
            },
            after: {
                fillColor: '#44cc44',
                strokeColor: '#44cc44',
                strokeWidth: 2,
                fillOpacity: 0.2,
                strokeOpacity: 0.9
            },
            pentagon: {
                fillColor: '#00000000', // Прозрачный
                strokeColor: '#9c27b0',
                strokeWidth: 3,
                strokeOpacity: 0.8,
                strokeStyle: 'dash'
            },
            highlight: {
                fillColor: '#ff00b7',
                strokeColor: '#ff00b7',
                strokeWidth: 4,
                fillOpacity: 0.5,
                strokeOpacity: 1.0
            }
        };
    }

    /**
     * Инициализирует карту
     */
    async init() {
        return new Promise((resolve, reject) => {
            ymaps.ready(() => {
                try {
                    this.map = new ymaps.Map('map', {
                        center: [55.751244, 37.618423], // Москва по умолчанию
                        zoom: 10,
                        controls: []
                    }, {
                        suppressMapOpenBlock: true
                    });
                    
                    // Обработчик клика на карту (вне полигонов)
                    this.map.events.add('click', (e) => {
                        // Проверяем, что клик был не на объекте
                        if (!e.get('target').geometry) {
                            this.clearHighlight();
                            this.closeAllBalloons();
                            
                            // Вызываем callback для выхода из режима редактирования точек
                            if (this.mapClickCallback) {
                                this.mapClickCallback();
                            }
                        }
                    });

                    // Добавляем контролы с кастомным позиционированием
                    // Вычисляем центр карты динамически
                    const mapContainer = document.getElementById('map');
                    const mapHeight = mapContainer.clientHeight;
                    const zoomControlHeight = 150; // Примерная высота контрола зума с ползунком
                    const topOffset = (mapHeight - zoomControlHeight) / 2 - 30; // Корректировка -30px для визуального центрирования
                    
                    const zoomControl = new ymaps.control.ZoomControl({
                        options: {
                            size: 'large',
                            position: {
                                right: 10,
                                top: topOffset
                            }
                        }
                    });
                    
                    this.map.controls.add(zoomControl);
                    this.map.controls.add('typeSelector');
                    this.map.controls.add('fullscreenControl');
                    
                    // Обновляем позицию при изменении размера окна
                    window.addEventListener('resize', () => {
                        const newMapHeight = mapContainer.clientHeight;
                        const newTopOffset = (newMapHeight - zoomControlHeight) / 2 - 30; // Та же корректировка
                        zoomControl.options.set('position', {
                            right: 10,
                            top: newTopOffset
                        });
                    });

                    // Создаем коллекции для полигонов
                    this.pentagonCollection = new ymaps.GeoObjectCollection(null, {
                        zIndex: 100
                    });
                    this.polygonCollection = new ymaps.GeoObjectCollection(null, {
                        zIndex: 200
                    });

                    // Добавляем только коллекцию полигонов
                    // Коллекция пентагонов будет добавлена при необходимости
                    this.map.geoObjects.add(this.polygonCollection);

                    // Обработчик изменения размера окна
                    window.addEventListener('resize', () => {
                        if (this.map) {
                            this.map.container.fitToViewport();
                        }
                    });

                    console.log('Карта инициализирована');
                    resolve();
                } catch (error) {
                    console.error('Ошибка инициализации карты:', error);
                    reject(error);
                }
            });
        });
    }

    /**
     * Отображает полигоны на карте
     */
    displayPolygons(geojsonData, mode = 'before', shouldCenter = false) {
        if (!this.map || !geojsonData) {
            console.warn('Карта или данные не загружены', { map: !!this.map, data: !!geojsonData });
            return;
        }

        // Очищаем предыдущие полигоны
        this.polygonCollection.removeAll();
        this.currentMode = mode;

        const style = mode === 'before' ? this.styles.before : this.styles.after;

        geojsonData.features.forEach(feature => {
            const polygon = this.createPolygonFromFeature(feature, style);
            if (polygon) {
                this.polygonCollection.add(polygon);
            }
        });

        // Центрируем карту только если указано
        if (shouldCenter && this.polygonCollection.getLength() > 0) {
            this.fitBounds();
        }
    }

    /**
     * Отображает полигоны в режиме сравнения
     */
    displayCompareMode(beforeData, afterData) {
        if (!this.map) return;

        this.polygonCollection.removeAll();
        this.currentMode = 'compare';

        // Добавляем полигоны "до" с меньшей прозрачностью
        beforeData.features.forEach(feature => {
            const style = { ...this.styles.before, fillOpacity: 0.15 };
            const polygon = this.createPolygonFromFeature(feature, style);
            if (polygon) {
                this.polygonCollection.add(polygon);
            }
        });

        // Добавляем полигоны "после" поверх
        afterData.features.forEach(feature => {
            const polygon = this.createPolygonFromFeature(feature, this.styles.after);
            if (polygon) {
                this.polygonCollection.add(polygon);
            }
        });

        if (this.polygonCollection.getLength() > 0) {
            this.fitBounds();
        }
    }

    /**
     * Создает полигон из GeoJSON feature
     */
    createPolygonFromFeature(feature, style) {
        try {
            const coordinates = feature.geometry.coordinates;
            
            // Преобразуем координаты из [lon, lat] в [lat, lon] для Яндекс Карт
            const yandexCoords = coordinates[0].map(coord => [coord[1], coord[0]]);

            const polygon = new ymaps.Polygon([yandexCoords], {
                // Свойства для балуна (всегда устанавливаем, управляем через openBalloonOnClick)
                hintContent: this.getHintContent(feature),
                balloonContent: this.getBalloonContent(feature)
            }, {
                fillColor: style.fillColor,
                strokeColor: style.strokeColor,
                strokeWidth: style.strokeWidth,
                fillOpacity: style.fillOpacity,
                strokeOpacity: style.strokeOpacity,
                strokeStyle: style.strokeStyle || 'solid',
                openBalloonOnClick: this.balloonsEnabled,
                openHintOnHover: this.balloonsEnabled
            });

            // Добавляем обработчики событий
            polygon.events.add('mouseenter', () => {
                // Не меняем стиль, если полигон уже выбран в редакторе
                const isSelected = this.isPolygonSelectedCallback && this.isPolygonSelectedCallback(polygon);
                if (!isSelected) {
                    polygon.options.set({
                        strokeColor: this.styles.highlight.strokeColor,
                        strokeWidth: this.styles.highlight.strokeWidth,
                        fillOpacity: this.styles.highlight.fillOpacity
                    });
                }
            });

            polygon.events.add('mouseleave', () => {
                // Не меняем стиль, если полигон выбран в редакторе или подсвечен
                const isSelected = this.isPolygonSelectedCallback && this.isPolygonSelectedCallback(polygon);
                if (this.highlightedPolygon !== polygon && !isSelected) {
                    polygon.options.set({
                        strokeColor: style.strokeColor,
                        strokeWidth: style.strokeWidth,
                        fillOpacity: style.fillOpacity
                    });
                }
            });

            polygon.events.add('click', (e) => {
                // Подсвечиваем полигон в любом режиме
                this.highlightPolygon(polygon, style);
                
                // Блокируем открытие балуна в режиме редактирования
                if (!this.balloonsEnabled) {
                    e.preventDefault();
                    
                    // Вызываем callback для редактора с событием
                    if (this.polygonClickCallback) {
                        this.polygonClickCallback(polygon, e.get('domEvent'));
                    }
                }
            });
            
            // Обработчик двойного клика
            polygon.events.add('dblclick', (e) => {
                if (!this.balloonsEnabled) {
                    e.preventDefault();
                    
                    if (this.polygonDblClickCallback) {
                        this.polygonDblClickCallback(polygon, e);
                    }
                }
            });

            // Сохраняем ссылку на feature
            polygon.properties.set('feature', feature);

            return polygon;
        } catch (error) {
            console.error('Ошибка создания полигона:', error, feature);
            return null;
        }
    }

    /**
     * Отображает границы пентагонов
     */
    displayPentagons(pentagons) {
        if (!this.map || !this.pentagonCollection) return;

        this.pentagonCollection.removeAll();

        pentagons.forEach(pentagon => {
            try {
                // Преобразуем координаты
                const yandexCoords = pentagon.coordinates.map(coord => [coord.lat, coord.lon]);

                const polygon = new ymaps.Polygon([yandexCoords], {
                    hintContent: `Пентагон: ${pentagon.pentagon_polygon_id}<br>Город: ${pentagon.city_name}`
                }, {
                    fillColor: this.styles.pentagon.fillColor,
                    strokeColor: this.styles.pentagon.strokeColor,
                    strokeWidth: this.styles.pentagon.strokeWidth,
                    strokeOpacity: this.styles.pentagon.strokeOpacity,
                    strokeStyle: this.styles.pentagon.strokeStyle
                });

                this.pentagonCollection.add(polygon);
            } catch (error) {
                console.error('Ошибка создания пентагона:', error, pentagon);
            }
        });
        
        // Убеждаемся, что коллекция добавлена на карту
        if (!this.pentagonsVisible) {
            this.map.geoObjects.add(this.pentagonCollection);
            this.pentagonsVisible = true;
        }
    }

    /**
     * Скрывает/показывает границы пентагонов
     */
    togglePentagons(show) {
        if (!this.pentagonCollection || !this.map) return;
        
        if (show && !this.pentagonsVisible) {
            this.map.geoObjects.add(this.pentagonCollection);
            this.pentagonsVisible = true;
        } else if (!show && this.pentagonsVisible) {
            this.map.geoObjects.remove(this.pentagonCollection);
            this.pentagonsVisible = false;
        }
    }

    /**
     * Подсвечивает выбранный полигон
     */
    highlightPolygon(polygon, originalStyle) {
        // Сбрасываем предыдущую подсветку
        if (this.highlightedPolygon && this.highlightedPolygon !== polygon) {
            // Проверяем, не выбран ли предыдущий полигон в редакторе
            const isPrevSelected = this.isPolygonSelectedCallback && this.isPolygonSelectedCallback(this.highlightedPolygon);
            
            // Сбрасываем стиль только если полигон НЕ выбран в редакторе
            if (!isPrevSelected) {
                const prevFeature = this.highlightedPolygon.properties.get('feature');
                const prevStyle = this.getStyleForFeature(prevFeature);
                this.highlightedPolygon.options.set({
                    strokeColor: prevStyle.strokeColor,
                    strokeWidth: prevStyle.strokeWidth,
                    fillOpacity: prevStyle.fillOpacity
                });
            }
        }

        // Подсвечиваем новый полигон
        polygon.options.set({
            strokeColor: this.styles.highlight.strokeColor,
            strokeWidth: this.styles.highlight.strokeWidth,
            fillOpacity: this.styles.highlight.fillOpacity
        });

        this.highlightedPolygon = polygon;
    }
    
    /**
     * Снимает подсветку с текущего полигона
     */
    clearHighlight() {
        if (this.highlightedPolygon) {
            const feature = this.highlightedPolygon.properties.get('feature');
            const style = this.getStyleForFeature(feature);
            this.highlightedPolygon.options.set({
                strokeColor: style.strokeColor,
                strokeWidth: style.strokeWidth,
                fillOpacity: style.fillOpacity
            });
            this.highlightedPolygon = null;
        }
    }

    /**
     * Получает стиль для feature в зависимости от режима
     */
    getStyleForFeature(feature) {
        return this.currentMode === 'before' ? this.styles.before : this.styles.after;
    }

    /**
     * Центрирует карту на всех полигонах
     */
    fitBounds() {
        if (!this.map || this.polygonCollection.getLength() === 0) return;

        try {
            const bounds = this.polygonCollection.getBounds();
            this.map.setBounds(bounds, {
                checkZoomRange: true,
                zoomMargin: 50
            });
        } catch (error) {
            console.error('Ошибка центрирования карты:', error);
        }
    }

    /**
     * Центрирует карту на конкретном полигоне по ID
     */
    focusOnPolygon(polygonId) {
        if (!this.polygonCollection) return;

        this.polygonCollection.each(polygon => {
            const feature = polygon.properties.get('feature');
            if (feature && String(feature.id) === String(polygonId)) {
                const bounds = polygon.geometry.getBounds();
                this.map.setBounds(bounds, {
                    checkZoomRange: true,
                    zoomMargin: 100
                });
                
                // Подсвечиваем полигон
                const style = this.getStyleForFeature(feature);
                this.highlightPolygon(polygon, style);
                
                // Открываем балун
                polygon.balloon.open();
                
                return false; // Прерываем итерацию
            }
        });
    }

    /**
     * Формирует содержимое подсказки
     */
    getHintContent(feature) {
        return `ID: ${feature.id || 'N/A'}<br>Город: ${feature.city_name || 'N/A'}`;
    }

    /**
     * Формирует содержимое балуна
     */
    getBalloonContent(feature) {
        // Подсчитываем количество точек в полигоне
        const pointsCount = feature.geometry && feature.geometry.coordinates && feature.geometry.coordinates[0] 
            ? feature.geometry.coordinates[0].length 
            : 0;
        
        // Извлекаем properties
        const props = feature.properties || {};
        
        // Форматируем площадь
        const formatArea = (area) => area ? `${area.toFixed(2)} м²` : 'N/A';
        
        // Форматируем булевы значения
        const formatBool = (val) => val ? 'Да' : 'Нет';
        
        return `
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 13px; line-height: 1.5; max-width: 300px;">
                <div style="margin-bottom: 8px; padding-bottom: 8px; border-bottom: 1px solid #e0e0e0;">
                    <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
                        <span style="color: #666; font-weight: 500;">ID:</span>
                        <span style="color: #333; font-weight: 600;">${feature.id || 'N/A'}</span>
                    </div>
                    <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
                        <span style="color: #666; font-weight: 500;">Город:</span>
                        <span style="color: #333;">${feature.city_name || 'N/A'}</span>
                    </div>
                    <div style="display: flex; justify-content: space-between;">
                        <span style="color: #666; font-weight: 500;">ID Родителя:</span>
                        <span style="color: #333;">${feature.pentagon_polygon_id || 'N/A'}</span>
                    </div>
                </div>
                
                ${props.org_count !== undefined ? `
                <div style="margin-bottom: 8px; padding-bottom: 8px; border-bottom: 1px solid #e0e0e0;">
                    <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
                        <span style="color: #666; font-weight: 500;">Кол-во организаций:</span>
                        <span style="color: #333;">${props.org_count}</span>
                    </div>
                    <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
                        <span style="color: #666; font-weight: 500;">Площадь (UTM):</span>
                        <span style="color: #333;">${formatArea(props.utm_area)}</span>
                    </div>
                    <div style="display: flex; justify-content: space-between;">
                        <span style="color: #666; font-weight: 500;">Объединен:</span>
                        <span style="color: #333;">${formatBool(props.is_merged)}</span>
                    </div>
                </div>
                ` : ''}
                
                <div style="margin-bottom: 8px; padding-bottom: 8px; border-bottom: 1px solid #e0e0e0;">
                    <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
                        <span style="color: #666; font-weight: 500;">Точек (текущее):</span>
                        <span style="color: #333;">${pointsCount}</span>
                    </div>
                    ${props.points_before_simplify !== undefined ? `
                    <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
                        <span style="color: #666; font-weight: 500;">Точек (до упрощения):</span>
                        <span style="color: #333;">${props.points_before_simplify}</span>
                    </div>
                    <div style="display: flex; justify-content: space-between;">
                        <span style="color: #666; font-weight: 500;">Площадь (до упрощения):</span>
                        <span style="color: #333;">${formatArea(props.area_before_simplify)}</span>
                    </div>
                    ` : ''}
                </div>
                
                ${props.namespaceIds && props.namespaceIds.length > 0 ? `
                <div>
                    <div style="color: #666; font-weight: 500; margin-bottom: 4px;">ID тегов:</div>
                    <div style="color: #333;">${props.namespaceIds.join(', ')}</div>
                </div>
                ` : ''}
            </div>
        `;
    }

    /**
     * Обновляет размер контейнера карты
     */
    updateSize() {
        if (this.map && this.map.container) {
            this.map.container.fitToViewport();
        }
    }
    
    /**
     * Отключает попапы (балуны)
     */
    disableBalloons() {
        this.balloonsEnabled = false;
        // Закрываем все открытые балуны
        this.closeAllBalloons();
        // Обновляем опции всех полигонов
        this.updatePolygonBalloonOptions();
    }
    
    /**
     * Включает попапы (балуны)
     */
    enableBalloons() {
        this.balloonsEnabled = true;
        // Обновляем опции всех полигонов
        this.updatePolygonBalloonOptions();
    }
    
    /**
     * Обновляет опции балунов для всех полигонов
     */
    updatePolygonBalloonOptions() {
        if (!this.polygonCollection) return;
        
        this.polygonCollection.each(polygon => {
            polygon.options.set('openBalloonOnClick', this.balloonsEnabled);
            polygon.options.set('openHintOnHover', this.balloonsEnabled);
        });
    }
    
    /**
     * Закрывает все открытые балуны
     */
    closeAllBalloons() {
        if (this.map && this.map.balloon) {
            this.map.balloon.close();
        }
    }
    
    /**
     * Устанавливает callback для клика на полигон
     */
    setPolygonClickCallback(callback) {
        this.polygonClickCallback = callback;
    }
    
    /**
     * Устанавливает callback для двойного клика на полигон
     */
    setPolygonDblClickCallback(callback) {
        this.polygonDblClickCallback = callback;
    }
    
    /**
     * Устанавливает callback для клика на карту
     */
    setMapClickCallback(callback) {
        this.mapClickCallback = callback;
    }
    
    /**
     * Устанавливает callback для проверки, выбран ли полигон
     */
    setIsPolygonSelectedCallback(callback) {
        this.isPolygonSelectedCallback = callback;
    }

    /**
     * Очищает все полигоны с карты
     */
    clear() {
        if (this.polygonCollection) {
            this.polygonCollection.removeAll();
        }
        if (this.pentagonCollection) {
            this.pentagonCollection.removeAll();
        }
        this.highlightedPolygon = null;
    }
}
