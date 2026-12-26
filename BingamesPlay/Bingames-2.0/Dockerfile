FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY Bingames/Bingames.csproj Bingames/
RUN dotnet restore Bingames/Bingames.csproj
COPY . .
RUN dotnet publish Bingames/Bingames.csproj -c Release -o /app --no-restore
FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /app .
ENV ASPNETCORE_URLS=http://0.0.0.0:10000
EXPOSE 10000
ENTRYPOINT ["dotnet","Bingames.dll"]
