# ---- build ----
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY backend/MELIO.Api/MELIO.Api.csproj backend/MELIO.Api/
RUN dotnet restore backend/MELIO.Api/MELIO.Api.csproj
COPY backend/ backend/
RUN dotnet publish backend/MELIO.Api/MELIO.Api.csproj -c Release -o /app --no-restore

# ---- migration bundle (yalniz build zamani) ----
FROM build AS bundle
# Program.cs acar olmadan baslamir. Bu saxta deyer yalniz bu build merhelesindedir, final imaja dusmur.
ENV Jwt__Key=build-only-dummy-key-0123456789-abcdefghij
RUN dotnet tool install --global dotnet-ef --version "10.0.*"
ENV PATH="$PATH:/root/.dotnet/tools"
RUN dotnet ef migrations bundle --project backend/MELIO.Api/MELIO.Api.csproj --self-contained -r linux-x64 -o /efbundle --force

# ---- migrate imaji ----
FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS migrate
WORKDIR /app
COPY --from=bundle /efbundle .
RUN mkdir -p /data && chown app:app /data
USER app
ENTRYPOINT ["./efbundle"]

# ---- API runtime (son merhele, default budur) ----
FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS final
WORKDIR /app
COPY --from=build /app .
RUN mkdir -p /data && chown app:app /data
USER app
ENV ASPNETCORE_URLS=http://+:5030
EXPOSE 5030
ENTRYPOINT ["dotnet", "MELIO.Api.dll"]