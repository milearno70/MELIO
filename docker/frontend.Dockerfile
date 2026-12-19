FROM nginx:1.27-alpine
COPY frontend/ /usr/share/nginx/html/
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY docker/frontend-config.js /usr/share/nginx/html/js/config.js
EXPOSE 80
