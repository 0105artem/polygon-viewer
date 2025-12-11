/**
 * Модуль для загрузки и управления данными полигонов
 */
class DataLoader {
    constructor() {
        this.polygonsBefore = null;  // join_polys_out1.json
        this.polygonsAfter = null;   // join_polys_out2.json
        this.pentagons = null;       // polygons_map_in2.json
        this.isLoaded = false;
    }

    /**
     * Загружает все необходимые данные
     */
    async loadAll() {
        try {
            const [beforeData, afterData, pentagonData] = await Promise.all([
                this.loadJSON('data/join_polys_out1.json'),
                this.loadJSON('data/join_polys_out2.json'),
                this.loadJSON('data/polygons_map_in2.json')
            ]);

            this.polygonsBefore = beforeData;
            this.polygonsAfter = afterData;
            this.pentagons = pentagonData;
            this.isLoaded = true;

            console.log('Данные загружены:', {
                polygonsBefore: this.polygonsBefore.features.length,
                polygonsAfter: this.polygonsAfter.features.length,
                pentagons: this.pentagons.length
            });

            return {
                polygonsBefore: this.polygonsBefore,
                polygonsAfter: this.polygonsAfter,
                pentagons: this.pentagons
            };
        } catch (error) {
            console.error('Ошибка загрузки данных:', error);
            throw error;
        }
    }

    /**
     * Загружает JSON файл
     */
    async loadJSON(url) {
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`Ошибка загрузки ${url}: ${response.status}`);
        }
        return await response.json();
    }

    /**
     * Получает список уникальных городов
     */
    getCities() {
        if (!this.isLoaded) return [];
        
        const cities = new Set();
        
        // Собираем города из обоих наборов данных
        this.polygonsBefore.features.forEach(feature => {
            if (feature.city_name) {
                cities.add(feature.city_name);
            }
        });
        
        this.polygonsAfter.features.forEach(feature => {
            if (feature.city_name) {
                cities.add(feature.city_name);
            }
        });

        return Array.from(cities).sort();
    }

    /**
     * Получает список уникальных pentagon_polygon_id
     */
    getPentagonIds() {
        if (!this.isLoaded) return [];
        
        const pentagonIds = new Set();
        
        // Собираем pentagon_polygon_id из обоих наборов данных
        this.polygonsBefore.features.forEach(feature => {
            if (feature.pentagon_polygon_id) {
                pentagonIds.add(feature.pentagon_polygon_id);
            }
        });
        
        this.polygonsAfter.features.forEach(feature => {
            if (feature.pentagon_polygon_id) {
                pentagonIds.add(feature.pentagon_polygon_id);
            }
        });

        return Array.from(pentagonIds).sort();
    }

    /**
     * Фильтрует полигоны по заданным критериям
     */
    filterPolygons(data, filters) {
        if (!data || !data.features) return data;

        const filtered = {
            type: 'FeatureCollection',
            features: data.features.filter(feature => {
                // Фильтр по городу
                if (filters.city && feature.city_name !== filters.city) {
                    return false;
                }

                // Фильтр по pentagon_polygon_id (теперь массив)
                if (filters.pentagonIds && filters.pentagonIds.length > 0) {
                    if (!filters.pentagonIds.includes(feature.pentagon_polygon_id)) {
                        return false;
                    }
                }

                return true;
            })
        };

        return filtered;
    }

    /**
     * Получает полигоны для указанного режима просмотра
     */
    getPolygonsForMode(mode, filters = {}) {
        if (!this.isLoaded) return null;

        switch (mode) {
            case 'before':
                return this.filterPolygons(this.polygonsBefore, filters);
            case 'after':
                return this.filterPolygons(this.polygonsAfter, filters);
            case 'compare':
                return {
                    before: this.filterPolygons(this.polygonsBefore, filters),
                    after: this.filterPolygons(this.polygonsAfter, filters)
                };
            default:
                return null;
        }
    }

    /**
     * Получает данные пентагонов с фильтрацией
     */
    getPentagons(filters = {}) {
        if (!this.isLoaded || !this.pentagons) return [];

        return this.pentagons.filter(pentagon => {
            // Фильтр по городу
            if (filters.city && pentagon.city_name !== filters.city) {
                return false;
            }

            // Фильтр по pentagon_polygon_id (теперь массив)
            if (filters.pentagonIds && filters.pentagonIds.length > 0) {
                if (!filters.pentagonIds.includes(String(pentagon.pentagon_polygon_id))) {
                    return false;
                }
            }

            return true;
        });
    }

    /**
     * Получает статистику по данным
     */
    getStatistics(mode, filters = {}) {
        if (!this.isLoaded) return null;

        const data = this.getPolygonsForMode(mode, filters);
        
        if (mode === 'compare') {
            return {
                totalBefore: data.before.features.length,
                totalAfter: data.after.features.length,
                cities: this.getCities().length
            };
        }

        return {
            total: data ? data.features.length : 0,
            cities: this.getCities().length
        };
    }
}
