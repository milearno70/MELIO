# ---- build ----
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY backend/MELIO.Api/MELIO.Api.csproj backend/MELIO.Api/
RUN dotnet restore backend/MELIO.Api/MELIO.Api.csproj
COPY backend/ backend/
RUN dotnet publish backend/MELIO.Api/MELIO.Api.csproj -c Release -o /app --no-restore

# ---- runtime ----
FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS final
WORKDIR /app
COPY --from=build /app .

# SQLite faylı üçün yazıla bilən qovluq (volume bura qoşulacaq)
RUN mkdir /data && chown app:app /data
USER app

ENV ASPNETCORE_URLS=http://+:5030
EXPOSE 5030
ENTRYPOINT ["dotnet", "MELIO.Api.dll"]